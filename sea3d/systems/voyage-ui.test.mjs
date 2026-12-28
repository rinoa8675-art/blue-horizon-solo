import test from 'node:test';
import assert from 'node:assert/strict';
import {headingLabel,coordinateLabel,remainingLabel,mountVoyageUI} from './voyage-ui.mjs';
test('heading uses normalized N/E/S/W bearings; rejects unknown readings',()=>{
 assert.equal(headingLabel(0),'000° N');assert.equal(headingLabel(Math.PI/2),'090° E');assert.equal(headingLabel(Math.PI),'180° S');assert.equal(headingLabel(-Math.PI/2),'270° W');assert.equal(headingLabel(2*Math.PI),'000° N');assert.equal(headingLabel(NaN),'—');
});
test('coordinates show actual hemisphere and invalid is unknown',()=>{
 assert.match(coordinateLabel({latitude:38.65,longitude:-9.65}),/38\.65° N.*9\.65° W/);
 assert.match(coordinateLabel({latitude:-20,longitude:80}),/20\.00° S.*80\.00° E/);
 assert.equal(coordinateLabel({latitude:NaN,longitude:0}),'좌표 확인 중');
});
test('remaining time uses safe positive engine value, not render elapsed or wall clock',()=>{
 assert.equal(remainingLabel(0),'0분');assert.equal(remainingLabel(90061000),'1일 1시간');assert.equal(remainingLabel(1),'1분');assert.equal(remainingLabel(-1),'—');
});
test('mount requires explicit view adapter rather than mutating game state',()=>assert.throws(()=>mountVoyageUI(null,null),/voyage_adapter_required/));
