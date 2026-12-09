// Optional per-studio spot noun (D6): gym config -> helper -> normalized studio.
// "spot" is the client default; a studio only carries a noun when gym config says so.
const assert = require('assert');
const { getGymConfig } = require('./gyms.config');
const { studioSpotNoun } = require('./providers/spot-map');
const { makeStudio, makeMetadata } = require('./providers/normalize');

// No config, no studio, empty list: no override.
assert.strictEqual(studioSpotNoun(null, { id: 1, name: 'Ride' }), undefined);
assert.strictEqual(studioSpotNoun({}, { id: 1, name: 'Ride' }), undefined);
assert.strictEqual(studioSpotNoun({ spotMap: { spotNounStudios: [] } }, { id: 1, name: 'Ride' }), undefined);
assert.strictEqual(studioSpotNoun({ spotMap: { spotNounStudios: [{ noun: 'bike', ids: ['1'] }] } }, null), undefined);

// ids compare as strings, names case-insensitively, first match wins, blank nouns are ignored.
const cfg = { spotMap: { spotNounStudios: [{ noun: ' ', ids: ['9'] }, { noun: 'bike', ids: ['1'] }, { noun: 'mat', namePattern: '^yoga' }] } };
assert.strictEqual(studioSpotNoun(cfg, { id: 1, name: 'x' }), 'bike');
assert.strictEqual(studioSpotNoun(cfg, { id: 9, name: 'x' }), undefined);
assert.strictEqual(studioSpotNoun(cfg, { id: 2, name: 'YOGA room' }), 'mat');
assert.strictEqual(studioSpotNoun(cfg, { id: 2, name: 'Barre' }), undefined);

// Real config: declared in gyms.config.js only; unlisted studios and gyms stay on the default.
assert.strictEqual(studioSpotNoun(getGymConfig('psycle-london'), { id: 108, name: 'Ride Studio 1' }), 'bike');
assert.strictEqual(studioSpotNoun(getGymConfig('psycle-london'), { id: 139, name: 'Barre Studio' }), undefined);
assert.strictEqual(studioSpotNoun(getGymConfig('jab-boxing'), { id: 6286, name: 'BOXING' }), undefined);

// Normalized shape: optional string, omitted (not null/empty) when absent.
assert.strictEqual(makeStudio({ id: 1, spotNoun: 'bike' }).spotNoun, 'bike');
assert.strictEqual(makeStudio({ id: 1, spotNoun: '  ' }).hasOwnProperty('spotNoun'), false);
assert.strictEqual(makeStudio({ id: 1, spotNoun: 5 }).hasOwnProperty('spotNoun'), false);
assert.strictEqual(makeStudio({ id: 1 }).hasOwnProperty('spotNoun'), false);
assert.strictEqual(makeMetadata({ studios: [{ id: 2, spotNoun: 'bike' }] }).studios[0].spotNoun, 'bike');

console.log('spot-noun: ok');
