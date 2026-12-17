import { test } from "node:test";
import assert from "node:assert/strict";
import { isAllowedPushEndpoint, pushPreview, pushText } from "./push";

test("aceita só serviços de push oficiais", () => {
  assert.equal(isAllowedPushEndpoint("https://fcm.googleapis.com/fcm/send/abc:123"), true);
  assert.equal(isAllowedPushEndpoint("https://web.push.apple.com/QGx1"), true);
  assert.equal(isAllowedPushEndpoint("https://updates.push.services.mozilla.com/wpush/v2/x"), true);
  assert.equal(isAllowedPushEndpoint("https://wns2-bn3p.notify.windows.com/w/?token=x"), true);
  assert.equal(isAllowedPushEndpoint("http://fcm.googleapis.com/fcm/send/abc"), false);
  assert.equal(isAllowedPushEndpoint("https://fcm.googleapis.com.evil.com/x"), false);
  assert.equal(isAllowedPushEndpoint("https://webagent-api:3001/x"), false);
  assert.equal(isAllowedPushEndpoint("https://169.254.169.254/latest"), false);
  assert.equal(isAllowedPushEndpoint("https://fcm.googleapis.com:8443/x"), false);
  assert.equal(isAllowedPushEndpoint("lixo"), false);
});

test("prévia de texto e mídia", () => {
  assert.equal(pushPreview("text", "  Oi,\n tudo bem? "), "Oi, tudo bem?");
  assert.equal(pushPreview("audio", null), "🎤 Áudio");
  assert.equal(pushPreview("image", "cardápio"), "📷 Foto · cardápio");
  assert.equal(pushPreview("text", "x".repeat(300)).length, 160);
});

test("textos por situação", () => {
  assert.equal(pushText({ kind: "message", contactName: "Padaria Sol", preview: "Oi", systemName: "Bookweb" }).title, "Padaria Sol");
  assert.match(pushText({ kind: "handoff", contactName: "Padaria Sol", preview: "Oi", systemName: "Bookweb" }).title, /Novo lead/);
  assert.match(pushText({ kind: "transfer", contactName: "A", preview: "Oi", systemName: "B", byName: "Ana", protocol: "BW-1" }).body, /Ana transferiu para você · BW-1/);
});
