const assert = require('node:assert/strict');
const { test } = require('node:test');
const { handleKeyboardShortcut } = require('../src/keyboard-shortcuts');

function createEvent(key, modifiers = {}) {
  return {
    key,
    ctrlKey: true,
    altKey: false,
    metaKey: false,
    shiftKey: false,
    repeat: false,
    prevented: false,
    preventDefault() { this.prevented = true; },
    ...modifiers,
  };
}

function createActions(options = {}) {
  const calls = [];
  const state = {
    dialogOpen: false,
    commitEnabled: true,
    pushEnabled: true,
    onCommit: () => calls.push('commit'),
    onPush: () => calls.push('push'),
    onOpenProjects: () => calls.push('projects'),
    onAdjustZoom: (action) => calls.push(action),
    ...options,
  };
  return { calls, state };
}

test('Ctrl + Enter ejecuta Commit desde la ventana principal', () => {
  const event = createEvent('Enter');
  const { calls, state } = createActions();

  assert.equal(handleKeyboardShortcut(event, state), true);
  assert.deepEqual(calls, ['commit']);
  assert.equal(event.prevented, true);
});

test('Ctrl + P ejecuta la acción existente de Pushear', () => {
  const event = createEvent('p');
  const { calls, state } = createActions();

  assert.equal(handleKeyboardShortcut(event, state), true);
  assert.deepEqual(calls, ['push']);
  assert.equal(event.prevented, true);
});

test('Ctrl + T abre el selector de proyectos y evita la acción predeterminada', () => {
  const event = createEvent('T');
  const { calls, state } = createActions();

  assert.equal(handleKeyboardShortcut(event, state), true);
  assert.deepEqual(calls, ['projects']);
  assert.equal(event.prevented, true);
});

test('los atajos no ejecutan acciones deshabilitadas', () => {
  const commitEvent = createEvent('Enter');
  const pushEvent = createEvent('p');
  const { calls, state } = createActions({ commitEnabled: false, pushEnabled: false });

  handleKeyboardShortcut(commitEvent, state);
  handleKeyboardShortcut(pushEvent, state);
  assert.deepEqual(calls, []);
  assert.equal(commitEvent.prevented, true);
  assert.equal(pushEvent.prevented, true);
});

test('los atajos se ignoran en diálogos y al mantener pulsada la combinación', () => {
  const dialogEvent = createEvent('p');
  const projectDialogEvent = createEvent('t');
  const projectRepeatEvent = createEvent('t', { repeat: true });
  const repeatEvent = createEvent('Enter', { repeat: true });
  const { calls, state } = createActions();

  handleKeyboardShortcut(dialogEvent, { ...state, dialogOpen: true });
  handleKeyboardShortcut(projectDialogEvent, { ...state, dialogOpen: true });
  handleKeyboardShortcut(projectRepeatEvent, state);
  handleKeyboardShortcut(repeatEvent, state);
  assert.deepEqual(calls, []);
  assert.equal(dialogEvent.prevented, true);
  assert.equal(projectDialogEvent.prevented, true);
  assert.equal(projectRepeatEvent.prevented, true);
  assert.equal(repeatEvent.prevented, true);
});

test('ignora combinaciones que tienen otros modificadores', () => {
  const events = [
    createEvent('Enter', { ctrlKey: false }),
    createEvent('Enter', { shiftKey: true }),
    createEvent('p', { altKey: true }),
    createEvent('p', { metaKey: true }),
    createEvent('t', { shiftKey: true }),
    createEvent('t', { altKey: true }),
    createEvent('t', { metaKey: true }),
    createEvent('+', { ctrlKey: false }),
    createEvent('-', { altKey: true }),
    createEvent('=', { metaKey: true }),
    createEvent('0', { shiftKey: true }),
  ];
  const { calls, state } = createActions();

  for (const event of events) assert.equal(handleKeyboardShortcut(event, state), false);
  assert.deepEqual(calls, []);
  assert.ok(events.every(({ prevented }) => !prevented));
});

test('ajusta y restablece el zoom con el teclado incluso dentro de un diálogo', () => {
  const { calls, state } = createActions({ dialogOpen: true });
  const events = [
    createEvent('+', { shiftKey: true }),
    createEvent('='),
    createEvent('+', { code: 'NumpadAdd' }),
    createEvent('-'),
    createEvent('-', { code: 'NumpadSubtract' }),
    createEvent('0'),
    createEvent('0', { code: 'Numpad0' }),
  ];

  for (const event of events) {
    assert.equal(handleKeyboardShortcut(event, state), true);
    assert.equal(event.prevented, true);
  }
  assert.deepEqual(calls, ['in', 'in', 'in', 'out', 'out', 'reset', 'reset']);
});

test('consume la repetición automática sin aplicar otro paso de zoom', () => {
  const { calls, state } = createActions();
  const event = createEvent('+', { repeat: true });

  assert.equal(handleKeyboardShortcut(event, state), true);
  assert.equal(event.prevented, true);
  assert.deepEqual(calls, []);
});
