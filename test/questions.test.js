'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { collectAnswers, formatAnswers, normalizeQuestions } = require('../backend/common/questions');

const phone = { id: '11111111', label: 'Phone', type: 'text', required: true };
const size = { id: '22222222', label: 'Team size', type: 'choice', required: false, choices: ['1-10', '11+'] };
const topic = { id: '33333333', label: 'Topic', type: 'longText', required: false };

test('questions are cleaned, keep a known id and get a new one otherwise', () => {
    const { questions, error } = normalizeQuestions([
        { id: '11111111', label: '  Your \n phone ', type: 'text', required: true, choices: ['ignored'] },
        { id: '11111111', label: 'Team size', type: 'choice', choices: [' 1-10 ', '', '11+', '1-10'] },
        { id: '$where', label: 'Topic' },
    ]);

    assert.equal(error, undefined);
    assert.deepEqual(questions[0], { id: '11111111', label: 'Your phone', type: 'text', required: true });
    assert.deepEqual(questions[1].choices, ['1-10', '11+']);
    assert.equal(questions[2].type, 'text');
    assert.equal(new Set(questions.map(({ id }) => id)).size, 3);
    for (const { id } of questions) assert.match(id, /^[a-f0-9]{8}$/);
});

test('invalid questions are refused', () => {
    const many = Array.from({ length: 6 }, (_, index) => ({ label: `Question ${index}` }));
    for (const [input, message] of [
        ['text', /^Invalid questions/],
        [[null], /^Question 1: write/],
        [[{ label: { $gt: '' } }], /^Question 1: write/],
        [[{ label: 'x'.repeat(201) }], /^Question 1: write/],
        [[{ label: 'Phone', type: 'file' }], /^Invalid questions/],
        [[{ label: 'Phone' }, { label: 'phone ' }], /^Question 2: this question is already/],
        [[{ label: 'Size', type: 'choice', choices: ['only', 'only'] }], /^Question 1: add 2 to 20/],
        [[{ label: 'Size', type: 'choice', choices: ['a', 'x'.repeat(101)] }], /^Question 1: add 2 to 20/],
        [many, /^You can ask up to 5/],
    ]) {
        assert.match(normalizeQuestions(input).error, message);
    }
});

test('answers are stored with the text of their question, without the empty ones', () => {
    const { answers } = collectAnswers([phone, size, topic], {
        11111111: ' +39 \n 123 ',
        22222222: '',
        33333333: 'First line\nsecond line\n',
        44444444: 'not a question',
    });

    assert.deepEqual(answers, [
        { label: 'Phone', value: '+39 123' },
        { label: 'Topic', value: 'First line\nsecond line' },
    ]);
    assert.equal(formatAnswers(answers), 'Phone\n+39 123\n\nTopic\nFirst line\nsecond line');
});

test('required answers and listed choices are enforced', () => {
    for (const input of [undefined, 'text', {}, { 11111111: '  ' }, { 11111111: { $ne: null } }]) {
        assert.equal(collectAnswers([phone], input).error, 'Please answer: Phone');
    }
    assert.equal(
        collectAnswers([size], { 22222222: 'everyone' }).error,
        'Choose one of the listed answers for: Team size'
    );
    assert.equal(collectAnswers([topic], { 33333333: 'x'.repeat(5000) }).answers[0].value.length, 1000);
    assert.deepEqual(collectAnswers(undefined, { 11111111: 'x' }), { answers: [] });
});
