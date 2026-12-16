import test from 'node:test';
import assert from 'node:assert/strict';

import {
  BALL_CHALOO_CALLOUT,
  getAudioClipForLabel,
  resolveCalloutFromToken,
  resolveCalloutFromCommentary,
  resolveBallCallout,
  oversToTotalBalls,
  buildDeliverySignature,
} from './ballCallout.js';

test('resolveCalloutFromToken maps every ball outcome accurately (1 -> SINGLE, 2 -> DOUBLE, 4 -> FOUR, 6 -> SIX, etc.)', () => {
  assert.deepEqual(resolveCalloutFromToken('0'), { label: 'DOT BALL', speech: 'Dot ball', tone: 'neutral', token: '0' });
  assert.deepEqual(resolveCalloutFromToken('1'), { label: 'SINGLE', speech: 'Single', tone: 'emerald', token: '1' });
  assert.deepEqual(resolveCalloutFromToken('2'), { label: 'DOUBLE', speech: 'Double', tone: 'sky', token: '2' });
  assert.deepEqual(resolveCalloutFromToken('3'), { label: 'TRIPLE', speech: 'Triple', tone: 'sky', token: '3' });
  assert.deepEqual(resolveCalloutFromToken('4'), { label: 'FOUR', speech: 'Four', tone: 'emerald-bright', token: '4' });
  assert.deepEqual(resolveCalloutFromToken('6'), { label: 'SIX', speech: 'Six', tone: 'gold', token: '6' });
  assert.deepEqual(resolveCalloutFromToken('W'), { label: 'WICKET', speech: 'Wicket', tone: 'red', token: 'W' });
  assert.deepEqual(resolveCalloutFromToken('Wd'), { label: 'WIDE', speech: 'Wide ball', tone: 'amber', token: 'Wd' });
  assert.deepEqual(resolveCalloutFromToken('2Wd'), { label: '2 WIDES', speech: '2 wides', tone: 'amber', token: '2Wd' });
  assert.deepEqual(resolveCalloutFromToken('Nb'), { label: 'NO BALL', speech: 'No ball', tone: 'amber', token: 'Nb' });
  assert.deepEqual(resolveCalloutFromToken('4Lb'), { label: '4 LEG BYES', speech: '4 leg byes', tone: 'purple', token: '4Lb' });
  assert.deepEqual(resolveCalloutFromToken('Wd+W'), { label: 'WIDE + WICKET', speech: 'Wide and wicket', tone: 'red', token: 'Wd+W' });
  assert.deepEqual(resolveCalloutFromToken('2B'), { label: 'DOUBLE', speech: 'Double', tone: 'sky', token: '2' });
});

test('resolveBallCallout handles over boundaries, commentary fallback, and run/wicket delta inference', () => {
  // Latest token in thisOver wins
  assert.equal(
    resolveBallCallout({ thisOverList: ['0', '1', '2'], overs: '18.3' }).label,
    'DOUBLE'
  );
  assert.equal(
    resolveBallCallout({ thisOverList: ['0', '1', '2', '4'], overs: '18.4' }).label,
    'FOUR'
  );

  // At over completion (.0) with empty thisOver, uses last delivery of prevOver
  assert.equal(
    resolveBallCallout({ thisOverList: [], prevOverList: ['0', '1', '6'], overs: '19.0' }).label,
    'SIX'
  );

  // Delta fallback when score increments by 2 runs without thisOver changing
  assert.equal(
    resolveBallCallout({
      thisOverList: ['0'],
      overs: '18.2',
      delta: { thisOverChanged: false, hasScoreAdvance: true, runsDelta: 2, wicketsDelta: 0, ballsDelta: 1 },
    }).label,
    'DOUBLE'
  );

  // Commentary fallback
  assert.equal(resolveCalloutFromCommentary('18.2: Rashid to David, FOUR!').label, 'FOUR');
  assert.equal(resolveCalloutFromCommentary('18.3: Rashid to David, 2 runs').label, 'DOUBLE');
});

test('oversToTotalBalls & buildDeliverySignature prevent duplicate voice playback', () => {
  assert.equal(oversToTotalBalls('18.2'), 110);
  const sig1 = buildDeliverySignature({ matchId: 'm1', innings: 2, overs: '18.2', runs: 160, wickets: 4, thisOverList: ['0', '1'] });
  const sig2 = buildDeliverySignature({ matchId: 'm1', innings: 2, overs: '18.2', runs: 160, wickets: 4, thisOverList: ['0', '1'] });
  const sig3 = buildDeliverySignature({ matchId: 'm1', innings: 2, overs: '18.3', runs: 162, wickets: 4, thisOverList: ['0', '1', '2'] });
  assert.equal(sig1, sig2);
  assert.notEqual(sig1, sig3);
});

test('BALL_CHALOO_CALLOUT & getAudioClipForLabel support BALL CHALOO!!', () => {
  assert.equal(BALL_CHALOO_CALLOUT.label, 'BALL CHALOO!!');
  assert.equal(BALL_CHALOO_CALLOUT.audioClip, 'ball-chaloo');
  assert.equal(getAudioClipForLabel('BALL CHALOO!!'), 'ball-chaloo');
  assert.equal(getAudioClipForLabel('SINGLE'), 'single');
  assert.equal(getAudioClipForLabel('DOUBLE'), 'double');
  assert.equal(getAudioClipForLabel('FOUR'), 'four-run');
  assert.equal(getAudioClipForLabel('DOT BALL'), 'no-run');
});
