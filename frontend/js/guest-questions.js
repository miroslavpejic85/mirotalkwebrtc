'use strict';

// Questions of the host in the booking and event registration forms (see backend/common/questions.js).

const GUEST_ANSWER_LENGTH = { text: 200, longText: 1000 };

function createGuestAnswerField(question) {
    if (question.type === 'choice') {
        const select = document.createElement('select');
        select.append(new Option(t('booking.chooseAnAnswer'), ''));
        question.choices.forEach((choice) => select.append(new Option(choice, choice)));
        return select;
    }
    const field = document.createElement(question.type === 'longText' ? 'textarea' : 'input');
    if (question.type === 'longText') field.rows = 3;
    else field.type = 'text';
    field.maxLength = GUEST_ANSWER_LENGTH[question.type];
    return field;
}

// Does nothing when the questions are already shown, so a page refresh of the times keeps the answers.
function renderGuestQuestions(container, questions = []) {
    const shown = JSON.stringify(questions);
    if (container.dataset.questions === shown) return;
    container.dataset.questions = shown;
    container.replaceChildren(
        ...questions.map((question) => {
            const label = document.createElement('label');
            const field = createGuestAnswerField(question);
            field.dataset.questionId = question.id;
            field.required = question.required;
            const text = document.createElement('span');
            text.append(question.label);
            if (!question.required) {
                const optional = document.createElement('span');
                optional.className = 'guest-field-optional';
                optional.textContent = t('booking.optional');
                text.append(' ', optional);
            }
            label.append(text, field);
            return label;
        })
    );
}

function readGuestAnswers(container) {
    return Object.fromEntries(
        [...container.querySelectorAll('[data-question-id]')].map((field) => [field.dataset.questionId, field.value])
    );
}
