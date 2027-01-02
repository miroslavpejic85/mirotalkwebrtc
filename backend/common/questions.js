'use strict';

const crypto = require('crypto');
const mongoose = require('mongoose');

// Questions a host adds to a meeting type or an event, answered by guests when they book or register.
const QUESTION_TYPES = ['text', 'longText', 'choice'];
const MAX_QUESTIONS = 5;
const MAX_LABEL = 200;
const MAX_CHOICES = 20;
const MAX_CHOICE = 100;
const MAX_ANSWER = { text: 200, longText: 1000 };
const ID_PATTERN = /^[a-f0-9]{8}$/;

const questionSchema = new mongoose.Schema(
    {
        id: { type: String, required: true },
        label: { type: String, required: true, maxlength: MAX_LABEL },
        type: { type: String, enum: QUESTION_TYPES, default: 'text' },
        required: { type: Boolean, default: false },
        choices: { type: [String], default: undefined },
    },
    { _id: false, id: false }
);

// Keeps the text of the question, so editing it later never changes what an old answer means.
const answerSchema = new mongoose.Schema(
    {
        label: { type: String, required: true, maxlength: MAX_LABEL },
        value: { type: String, required: true, maxlength: MAX_ANSWER.longText },
    },
    { _id: false }
);

const oneLine = (value) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '');

// Validates the questions sent by a host; returns { questions } or { error }.
function normalizeQuestions(input) {
    if (!Array.isArray(input)) return { error: 'Invalid questions' };
    if (input.length > MAX_QUESTIONS) return { error: `You can ask up to ${MAX_QUESTIONS} questions` };
    const questions = [];
    for (const [index, item] of input.entries()) {
        const number = index + 1;
        const label = oneLine(item?.label);
        if (!label || label.length > MAX_LABEL) {
            return { error: `Question ${number}: write a text of up to ${MAX_LABEL} characters` };
        }
        if (questions.some((question) => question.label.toLowerCase() === label.toLowerCase())) {
            return { error: `Question ${number}: this question is already in the list` };
        }
        const type = item.type ?? 'text';
        if (!QUESTION_TYPES.includes(type)) return { error: 'Invalid questions' };
        // A known id is kept, so guests who already have the form open can still send it.
        const reusable = ID_PATTERN.test(item.id) && !questions.some((question) => question.id === item.id);
        const question = {
            id: reusable ? item.id : crypto.randomBytes(4).toString('hex'),
            label,
            type,
            required: item.required === true,
        };
        if (type === 'choice') {
            const choices = [...new Set((Array.isArray(item.choices) ? item.choices : []).map(oneLine))].filter(
                Boolean
            );
            if (
                choices.length < 2 ||
                choices.length > MAX_CHOICES ||
                choices.some((choice) => choice.length > MAX_CHOICE)
            ) {
                return {
                    error: `Question ${number}: add 2 to ${MAX_CHOICES} different choices of up to ${MAX_CHOICE} characters`,
                };
            }
            question.choices = choices;
        }
        questions.push(question);
    }
    return { questions };
}

// Checks the answers of a guest, sent as { [question id]: text }; returns { answers } or { error }.
function collectAnswers(questions, input) {
    const answers = [];
    for (const question of questions || []) {
        const raw = input && typeof input === 'object' && Object.hasOwn(input, question.id) ? input[question.id] : '';
        const value = question.type === 'longText' ? (typeof raw === 'string' ? raw.trim() : '') : oneLine(raw);
        if (!value) {
            if (question.required) return { error: `Please answer: ${question.label}` };
            continue;
        }
        if (question.type === 'choice' && !question.choices.includes(value)) {
            return { error: `Choose one of the listed answers for: ${question.label}` };
        }
        answers.push({ label: question.label, value: value.slice(0, MAX_ANSWER[question.type] || MAX_CHOICE) });
    }
    return { answers };
}

// Plain text for emails and calendar events.
function formatAnswers(answers) {
    return (answers || []).map(({ label, value }) => `${label}\n${value}`).join('\n\n');
}

module.exports = { answerSchema, collectAnswers, formatAnswers, normalizeQuestions, questionSchema };
