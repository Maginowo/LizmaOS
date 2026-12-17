import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCecLine } from '../src/cec.js';
import { parseActive } from '../src/network.js';
import { classifyStream } from '../src/audio.js';
import { parseDevices } from '../src/bluetooth.js';
import { splitTerse } from '../src/lib/exec.js';
import { fileType } from '../src/media.js';

test('CEC: remote buttons from cec-client traffic', () => {
  assert.equal(parseCecLine('TRAFFIC: [          4182]\t>> 04:44:01'), 'up');
  assert.equal(parseCecLine('TRAFFIC: [          4182]\t>> 04:44:00'), 'ok');
  assert.equal(parseCecLine('TRAFFIC: [          4182]\t>> 04:44:0d'), 'back');
  assert.equal(parseCecLine('TRAFFIC: [          4182]\t>> 04:44:46'), 'pause');
  assert.equal(parseCecLine('TRAFFIC: [          4182]\t>> 04:41:24'), 'play');
  assert.equal(parseCecLine('TRAFFIC: [          4182]\t>> 04:45'), null); // key released
  assert.equal(parseCecLine('TRAFFIC: [          4182]\t<< 40:44:01'), null); // sent by us
  assert.equal(parseCecLine('DEBUG: something else'), null);
});

test('nmcli terse output', () => {
  assert.deepEqual(splitTerse('Hotspot\\: Ani:802-11-wireless:wlan0'), ['Hotspot: Ani', '802-11-wireless', 'wlan0']);
  assert.deepEqual(parseActive('lo:loopback:lo\nHotspot Ani:802-11-wireless:wlan0\n'), { kind: 'wifi', name: 'Hotspot Ani', device: 'wlan0' });
  assert.deepEqual(parseActive('Wired connection 1:802-3-ethernet:eth0\n'), { kind: 'ethernet', name: 'Kabel', device: 'eth0' });
  assert.equal(parseActive('lo:loopback:lo\n'), null);
});

test('audio stream classification', () => {
  assert.equal(classifyStream({ 'application.name': 'ALSA plug-in [librespot]', 'application.process.binary': 'librespot' }), 'spotify');
  assert.equal(classifyStream({ 'application.name': 'Shairport Sync' }), 'airplay');
  assert.equal(classifyStream({ 'node.name': 'bluez_input.AA_BB_CC_DD_EE_FF.2', 'device.api': 'bluez5' }), 'bluetooth');
  assert.equal(classifyStream({ 'application.name': 'mpv' }), 'mpv');
  assert.equal(classifyStream({ 'application.name': 'Chromium' }), null);
});

test('bluetoothctl connected devices', () => {
  assert.deepEqual(parseDevices('Device AA:BB:CC:DD:EE:FF Telefon Ani\nDevice 11:22:33:44:55:66 Pixel\n'), ['Telefon Ani', 'Pixel']);
});

test('media file types', () => {
  assert.equal(fileType('Film.MKV'), 'video');
  assert.equal(fileType('utwór.flac'), 'audio');
  assert.equal(fileType('zdjęcie.JPG'), 'image');
  assert.equal(fileType('notatki.txt'), null);
});
