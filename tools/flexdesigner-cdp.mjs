// Drives a FlexDesigner started with --remote-debugging-port (default 9333, override with CDP_PORT).
// usage: node flexdesigner-cdp.mjs eval <js> | shot <out.png> | devshot <serial> <out.png> | click <x> <y> | type <text>
const [cmd, a1, a2] = process.argv.slice(2);
const PORT = process.env.CDP_PORT ?? '9333';
const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
const page = list.find(p => p.type === 'page' && p.title === 'FlexDesigner');
const ws = new WebSocket(page.webSocketDebuggerUrl);
let id = 0; const pending = new Map();
ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
const call = (method, params = {}) => new Promise(r => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
await new Promise(r => ws.onopen = r);
if (cmd === 'eval') {
  const r = await call('Runtime.evaluate', { expression: a1, awaitPromise: true, returnByValue: true });
  console.log(JSON.stringify(r.result?.result?.value ?? r.result, null, 1));
} else if (cmd === 'shot') {
  const r = await call('Page.captureScreenshot', { format: 'png' });
  (await import('fs')).writeFileSync(a1, Buffer.from(r.result.data, 'base64'));
  console.log('saved', a1);
} else if (cmd === 'devshot') {
  // real device screen capture (2170x60 png)
  const out = (await import('path')).resolve(a2);
  const r = await call('Runtime.evaluate', { expression: `window.electronAPI.takeDeviceScreenshot(${JSON.stringify(a1)}, ${JSON.stringify(out)}).then(JSON.stringify)`, awaitPromise: true, returnByValue: true });
  console.log(r.result?.result?.value);
} else if (cmd === 'type') {
  await call('Runtime.evaluate', { expression: 'document.activeElement.select && document.activeElement.select()' });
  await call('Input.insertText', { text: a1 });
  console.log('typed');
} else if (cmd === 'key') {
  for (const type of ['keyDown', 'keyUp']) await call('Input.dispatchKeyEvent', { type, key: a1, code: a1, windowsVirtualKeyCode: a1 === 'Enter' ? 13 : 27 });
  console.log('key');
} else if (cmd === 'click') {
  for (const type of ['mousePressed', 'mouseReleased'])
    await call('Input.dispatchMouseEvent', { type, x: +a1, y: +a2, button: 'left', clickCount: 1 });
  console.log('clicked');
}
ws.close();
