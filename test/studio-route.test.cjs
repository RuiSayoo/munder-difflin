/**
 * Getting around the studio: route planning (studio/route.ts) and the elevator
 * controller (studio/elevatorCore.ts). Both are pure, so the elevator is driven
 * here with a fixed time step and plain rider ids.
 */
const test = require('node:test');
const assert = require('node:assert');
const load = require('./load-ts.cjs');

const R = load('src/renderer/src/scene/office/studio/route.ts');
const { ElevatorCore } = load('src/renderer/src/scene/office/studio/elevatorCore.ts');
const L = load('src/renderer/src/scene/office/studio/layout.ts');

test('same floor: one walk leg; already there: nothing', () => {
  assert.deepStrictEqual(R.planRoute({ floor: 'ship', x: 40 }, { floor: 'ship', x: 200 }), [{ kind: 'walk', floor: 'ship', x: 200 }]);
  assert.deepStrictEqual(R.planRoute({ floor: 'ship', x: 200 }, { floor: 'ship', x: 200 }), []);
});

test('another floor: walk to the landing, ride, walk on', () => {
  assert.deepStrictEqual(R.planRoute({ floor: 'ship', x: 8 }, { floor: 'research', x: 68 }), [
    { kind: 'walk', floor: 'ship', x: L.ELEVATOR.waitX },
    { kind: 'ride', from: 'ship', to: 'research' },
    { kind: 'walk', floor: 'research', x: 68 },
  ]);
  // from the landing itself there is no first walk
  const legs = R.planRoute({ floor: 'production', x: L.ELEVATOR.waitX }, { floor: 'ship', x: 100 });
  assert.strictEqual(legs[0].kind, 'ride');
});

test('targets are kept on the walkable stretch (never into the shaft or the wall)', () => {
  const [leg] = R.planRoute({ floor: 'ship', x: 100 }, { floor: 'ship', x: 9999 });
  assert.strictEqual(leg.x, L.WALK_X1);
  const [leg2] = R.planRoute({ floor: 'ship', x: 100 }, { floor: 'ship', x: -50 });
  assert.strictEqual(leg2.x, L.WALK_X0);
  assert.ok(L.ELEVATOR.waitX >= L.WALK_X0 && L.ELEVATOR.waitX <= L.WALK_X1, 'the landing is walkable');
  assert.strictEqual(R.floorsApart('ship', 'research'), 2);
});

/** Run the car, answering every 'board' at once (riders step straight in). */
function run(core, seconds, { autoBoard = true } = {}) {
  const log = [];
  for (let t = 0; t < seconds; t += 0.05) {
    for (const e of core.update(0.05)) {
      log.push(e);
      if (e.type === 'board' && autoBoard) core.boarded(e.id);
    }
  }
  return log;
}

test('a call brings the car, the rider boards, rides and arrives', () => {
  const car = new ElevatorCore(0);
  car.call('a', 1, 2);
  const log = run(car, 10);
  assert.deepStrictEqual(log.map((e) => `${e.type}:${e.id}@${e.level}`), ['board:a@1', 'arrive:a@2']);
  assert.strictEqual(car.level, 2);
  assert.deepStrictEqual(car.ridersIn(), []);
});

test('first come, first served', () => {
  const car = new ElevatorCore(1);
  car.call('first', 0, 1);
  car.call('second', 2, 0);
  const order = run(car, 20).filter((e) => e.type === 'board').map((e) => e.id);
  assert.deepStrictEqual(order, ['first', 'second']);
});

test('one stop serves everyone waiting there, up to capacity', () => {
  const car = new ElevatorCore(2, { capacity: 3 });
  for (const id of ['a', 'b', 'c', 'd']) car.call(id, 0, 2);
  const log = run(car, 30);
  const boardStops = log.filter((e) => e.type === 'board');
  assert.deepStrictEqual(boardStops.slice(0, 3).map((e) => e.id), ['a', 'b', 'c'], 'three board together');
  const arrivals = log.filter((e) => e.type === 'arrive');
  assert.deepStrictEqual(arrivals.slice(0, 3).map((e) => e.id).sort(), ['a', 'b', 'c'], 'and get off together');
  assert.ok(boardStops.some((e) => e.id === 'd'), 'the fourth gets the next trip');
});

test('the doors are shut whenever the car moves', () => {
  const car = new ElevatorCore(0);
  car.call('a', 0, 2);
  car.call('b', 2, 1);
  let last = car.level;
  for (let t = 0; t < 30; t += 0.05) {
    for (const e of car.update(0.05)) if (e.type === 'board') car.boarded(e.id);
    if (car.level !== last) assert.strictEqual(car.doors, 0, `moving at ${car.level} with doors ${car.doors}`);
    last = car.level;
  }
});

test('a rider who never walks in is reported missed, and the car moves on', () => {
  const car = new ElevatorCore(0, { boardTimeout: 1 });
  car.call('slow', 0, 2);
  car.call('next', 1, 2);
  const log = run(car, 15, { autoBoard: false });
  assert.ok(log.some((e) => e.type === 'missed' && e.id === 'slow'));
  assert.ok(log.some((e) => e.type === 'board' && e.id === 'next'), 'the car did not hang on the no-show');
});

test('cancel forgets a rider wherever it is', () => {
  const car = new ElevatorCore(0);
  car.call('a', 1, 2);
  car.cancel('a');
  assert.deepStrictEqual(run(car, 5), []);
  assert.strictEqual(car.isWaiting('a'), false);
});
