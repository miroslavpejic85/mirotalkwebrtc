'use strict';

// Editor for the questions of a meeting type or an event. The limits are checked by backend/common/questions.js.

const MAX_QUESTIONS = 5;

// The API names the question with the problem: "Question 2: …". Finds its card and the field to correct.
function findQuestionError(message) {
    const [, number] = /^Question (\d+):/.exec(message || '') || [];
    if (!number) return null;
    return { index: number - 1, field: /different choices/.test(message) ? '.question-choices' : '.question-label' };
}

function buildQuestionCard(question = {}) {
    const card = document.createElement('div');
    card.className = 'question-card';
    card.dataset.questionId = question.id || '';
    const types = [
        ['text', t('manage.shortText')],
        ['longText', t('manage.longText')],
        ['choice', t('manage.listOfChoices')],
    ];
    card.innerHTML = `<div class="question-card-top">
            <strong></strong>
            <button type="button" class="question-remove" title="${t('manage.removeQuestion')}"><i class="uil uil-trash-alt"></i></button>
        </div>
        <input type="text" class="question-label" maxlength="200" />
        <div class="question-card-options">
            <select class="question-type" aria-label="${t('manage.answerType')}">${types
                .map(([value, label]) => `<option value="${value}">${label}</option>`)
                .join('')}</select>
            <label class="availability-publish question-required">
                <input type="checkbox" role="switch" />
                <span class="availability-switch" aria-hidden="true"></span>
                <span>${t('manage.requiredAnswer')}</span>
            </label>
        </div>
        <label class="question-choices-field">${t('manage.oneChoicePerLine')}<textarea class="question-choices" rows="3"></textarea></label>
        <p class="question-error" role="alert" hidden></p>`;
    card.querySelector('.question-label').value = question.label || '';
    card.querySelector('.question-type').value = question.type || 'text';
    card.querySelector('.question-required input').checked = question.required === true;
    card.querySelector('.question-choices').value = (question.choices || []).join('\n');
    return card;
}

// Fills `root` with the editor and returns { get, set, showError }.
function createQuestionsEditor(root, questions = []) {
    root.classList.add('questions-editor');
    root.innerHTML = `<div class="questions-heading">
            <strong>${t('manage.questionsForGuests')}</strong>
            <small>${t('manage.questionsForGuestsHint', { max: MAX_QUESTIONS })}</small>
        </div>
        <div class="question-list"></div>
        <button type="button" class="availability-secondary question-add"><i class="uil uil-plus"></i> ${t('manage.addQuestion')}</button>`;
    const list = root.querySelector('.question-list');
    const addButton = root.querySelector('.question-add');

    const refresh = () => {
        [...list.children].forEach((card, index) => {
            const name = t('manage.questionNumber', { number: index + 1 });
            card.querySelector('strong').textContent = name;
            card.querySelector('.question-label').setAttribute('aria-label', name);
            card.querySelector('.question-remove').setAttribute('aria-label', `${t('manage.removeQuestion')}: ${name}`);
            card.querySelector('.question-choices-field').hidden =
                card.querySelector('.question-type').value !== 'choice';
        });
        addButton.hidden = list.children.length >= MAX_QUESTIONS;
    };
    const set = (items) => {
        list.replaceChildren(...items.map(buildQuestionCard));
        refresh();
    };

    addButton.addEventListener('click', () => {
        list.append(buildQuestionCard());
        refresh();
        list.lastElementChild.querySelector('.question-label').focus();
    });
    list.addEventListener('click', (event) => {
        const button = event.target.closest('.question-remove');
        if (!button) return;
        button.closest('.question-card').remove();
        refresh();
        (addButton.hidden ? list.querySelector('.question-label') : addButton).focus();
    });
    list.addEventListener('change', refresh);

    const clearErrors = () => {
        list.querySelectorAll('.question-error').forEach((error) => (error.hidden = true));
        list.querySelectorAll('[aria-invalid]').forEach((field) => {
            field.removeAttribute('aria-invalid');
            field.removeAttribute('aria-describedby');
        });
    };
    list.addEventListener('input', clearErrors);
    // Shows an API error next to the question it is about. Returns false when it is about something else.
    const showError = (message) => {
        clearErrors();
        const { index, field: selector } = findQuestionError(message) || {};
        const card = list.children[index];
        if (!card) return false;
        const error = card.querySelector('.question-error');
        error.id = `${root.id}-error-${index}`;
        error.textContent = tServer(message);
        error.hidden = false;
        const field = card.querySelector(selector);
        field.setAttribute('aria-invalid', 'true');
        field.setAttribute('aria-describedby', error.id);
        field.focus();
        return true;
    };
    set(questions);

    return {
        set,
        showError,
        get: () =>
            [...list.children].map((card) => {
                const type = card.querySelector('.question-type').value;
                return {
                    id: card.dataset.questionId || undefined,
                    label: card.querySelector('.question-label').value,
                    type,
                    required: card.querySelector('.question-required input').checked,
                    choices: type === 'choice' ? card.querySelector('.question-choices').value.split('\n') : undefined,
                };
            }),
    };
}

// What a guest wrote, for the booking cards and the attendee list. Empty when there is nothing to show.
function guestAnswersHtml(answers = []) {
    if (!answers.length) return '';
    return `<dl class="guest-answers">${answers
        .map(({ label, value }) => `<div><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd></div>`)
        .join('')}</dl>`;
}
