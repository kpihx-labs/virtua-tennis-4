const clamp = (x, min, max) => Math.min(max, Math.max(min, x));
const other = i => 1 - i;
const side = i => i === 0 ? 1 : -1;
const vector = () => ({ x: 0, z: 0 });
const ballAt = (x, y, z) => ({ x, y, z, vx: 0, vy: 0, vz: 0, bounces: 0, hitter: null, serve: false, net: false });

export function scorePoint(score, winner, rules) {
  const match = rules.match;
  const loser = other(winner);
  score.points[winner]++;
  const target = score.tie ? match.tiebreakPoints : 4;
  if (score.points[winner] < target || (match.winByTwo && score.points[winner] - score.points[loser] < 2)) {
    if (score.tie && (score.points[0] + score.points[1]) % 2 === 1) score.server = other(score.server);
    return;
  }
  score.games[winner]++;
  const winSet = score.tie || (score.games[winner] >= match.gamesPerSet &&
    (!match.winByTwo || score.games[winner] - score.games[loser] >= 2));
  score.server = other(score.tie ? score.tieServer : score.server);
  score.points = [0, 0];
  score.tie = false;
  if (winSet) {
    score.history.push([...score.games]);
    score.sets[winner]++;
    if (score.sets[winner] >= match.setsToWin) score.winner = winner;
    else score.games = [0, 0];
  } else if (score.games.every(games => games === match.tiebreakAt)) {
    score.tie = true;
    score.tieServer = score.server;
  }
}

export function pointText(score, labels, index) {
  const p = score.points[index];
  if (score.tie) return String(p);
  return labels[p > 3 && p > score.points[other(index)] ? 4 : Math.min(p, 3)];
}

export class Match {
  constructor(config, court) {
    this.config = config;
    this.court = court;
    this.dt = 1 / config.core.simulation.fixedStepHz;
    this.rules = config.rules;
    this.physics = this.rules.physics;
    this.calibration = config.controls.players[0].swingCalibration;
    this.state = {
      phase: 'ready', tick: 0, phaseTime: 0, random: config.core.simulation.seed >>> 0,
      score: { points: [0, 0], games: [0, 0], sets: [0, 0], server: this.rules.match.firstServer,
        tie: false, tieServer: 0, history: [], winner: null },
      players: [0, 1].map(() => ({ ...vector(), vx: 0, vz: 0, swing: 0, gesture: 'flat', stamina: 1 })),
      ball: ballAt(0, 0, 0), faults: 0, power: 0, pending: null, decision: null,
      pointWinner: null, rally: 0, event: '', serial: 0, serveAim: 0, aiPlan: null,
    };
    this.prepare();
  }

  prepare() {
    const s = this.state;
    const turn = s.score.points.reduce((a, b) => a + b, 0) % 2 ? -1 : 1;
    s.serveSide = turn;
    s.players.forEach((player, i) => {
      Object.assign(player, { x: side(i) * turn * this.court.widthSingles * 0.21, z: side(i) * (this.court.length / 2 + 0.52),
        vx: 0, vz: 0, swing: 0 });
    });
    const server = s.players[s.score.server];
    s.ball = ballAt(server.x + side(s.score.server) * 0.34, 1.18, server.z - side(s.score.server) * 0.3);
    Object.assign(s, { phase: 'ready', phaseTime: 0, rally: 0, power: 0, pending: null, aiPlan: null });
  }

  random() {
    const s = this.state;
    s.random = (Math.imul(s.random, 1664525) + 1013904223) >>> 0;
    return s.random / 0x100000000;
  }

  emit(event) {
    this.state.event = event;
    this.state.serial++;
  }

  advance() {
    if (['point', 'fault'].includes(this.state.phase)) this.prepare();
  }

  finish(winner, reason) {
    const s = this.state;
    const currentServer = s.score.server;
    s.pointWinner = winner;
    s.decision = reason;
    scorePoint(s.score, winner, this.rules);
    s.pointServer = currentServer;
    s.faults = 0;
    s.phase = s.score.winner === null ? 'point' : 'ended';
    this.emit('point');
  }

  fault(reason) {
    const s = this.state;
    s.decision = reason;
    if (reason !== 'let') s.faults++;
    if (s.faults >= this.rules.scoring.serveFaultsAllowed) return this.finish(other(s.score.server), 'double');
    s.phase = 'fault';
    this.emit('fault');
  }

  move(index, x, z, speed) {
    const player = this.state.players[index];
    const factor = Math.max(1, Math.hypot(x, z));
    const dx = x / factor * speed * this.dt;
    const dz = z / factor * speed * this.dt;
    const halfWidth = this.court.widthDoubles / 2 + this.physics.runout;
    const far = this.court.length / 2 + this.physics.runout;
    const previousX = player.x;
    const previousZ = player.z;
    player.x = clamp(player.x + dx, -halfWidth, halfWidth);
    player.z = side(index) * clamp(side(index) * (player.z + dz), 0.75, far);
    player.vx = (player.x - previousX) / this.dt;
    player.vz = (player.z - previousZ) / this.dt;
  }

  launch(index, shot, aim, depth, power, serve = false) {
    const s = this.state;
    const b = s.ball;
    const width = this.court.widthSingles / 2;
    const p = this.physics;
    const time = serve ? p.serveTime * (1.12 - 0.24 * power) : p.shotTime[shot] * (1.13 - 0.25 * power);
    const targetX = serve ? -side(index) * s.serveSide * width * 0.42 + aim * p.serveAim :
      aim * width * (0.72 + power * 0.27);
    const targetZ = -side(index) * (serve ? this.court.serviceLine * (0.73 + power * 0.12) :
      this.court.length / 2 * clamp(0.75 + depth * 0.18 + (shot === 'slice' ? -0.15 : 0), 0.36, 1.08));
    const vy = (p.ballRadius - b.y) / time + p.gravity * time / 2 + p.gravity * this.dt / 2;
    Object.assign(b, { vx: (targetX - b.x) / time, vz: (targetZ - b.z) / time, vy,
      hitter: index, serve, net: false, bounces: 0, age: 0 });
    const player = s.players[index];
    player.swing = 0.38;
    player.gesture = serve ? 'serve' : shot;
    if (this.rules.stamina.enabled) player.stamina = Math.max(0, player.stamina - this.rules.stamina.drainPerSwing * (0.6 + power));
    s.rally++;
    s.power = index === 0 ? power : s.power;
    s.aiPlan = null;
    this.emit('hit');
  }

  startServe(index, shot, aim, power) {
    const s = this.state;
    s.phase = 'toss';
    s.phaseTime = 0;
    s.serveAim = aim;
    s.servePower = power;
    s.serveShot = shot;
    s.players[index].gesture = 'serve';
  }

  bounce() {
    const s = this.state;
    const b = s.ball;
    const index = b.hitter;
    const p = this.physics;
    const target = -side(index);
    const { widthSingles, length, serviceLine, bounce } = this.court;
    const tolerance = p.outTolerance + p.ballRadius;
    if (b.bounces) return this.finish(index, 'second');
    const onHalf = b.z * target > 0;
    const inWidth = Math.abs(b.x) <= widthSingles / 2 + tolerance;
    if (b.serve) {
      const inDiagonal = b.x * target * s.serveSide >= -tolerance;
      if (!onHalf || !inWidth || !inDiagonal || Math.abs(b.z) > serviceLine + tolerance) return this.fault('out');
      if (b.net) return this.fault('let');
    } else if (!onHalf || !inWidth || Math.abs(b.z) > length / 2 + tolerance) {
      return this.finish(other(index), b.net ? 'net' : 'out');
    }
    b.bounces++;
    b.y = p.ballRadius;
    b.vy = Math.abs(b.vy) * bounce.restitution;
    b.vx *= bounce.friction;
    b.vz *= bounce.friction;
    this.emit('bounce');
  }

  progressBall() {
    const b = this.state.ball;
    const previous = { x: b.x, y: b.y, z: b.z };
    const dt = this.dt;
    b.vy -= this.physics.gravity * dt;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.z += b.vz * dt;
    b.age += dt;
    if (previous.z * side(b.hitter) > 0 && b.z * side(b.hitter) <= 0) {
      const fraction = previous.z / (previous.z - b.z);
      const x = previous.x + (b.x - previous.x) * fraction;
      const y = previous.y + (b.y - previous.y) * fraction;
      const net = this.court.netHeight;
      if (Math.abs(x) < this.court.widthDoubles / 2 + 0.35 && y < net + this.physics.ballRadius) {
        b.net = true;
        if (b.serve && y > net - 0.045) {
          b.vz *= 0.94;
        } else if (b.serve) {
          return this.fault('net');
        } else {
          return this.finish(other(b.hitter), 'net');
        }
      }
    }
    if (b.y <= this.physics.ballRadius) {
      const fraction = clamp((previous.y - this.physics.ballRadius) / (previous.y - b.y), 0, 1);
      b.x = previous.x + (b.x - previous.x) * fraction;
      b.z = previous.z + (b.z - previous.z) * fraction;
      this.bounce();
    }
  }

  intercept() {
    const ball = this.state.ball;
    const { length, widthSingles, bounce } = this.court;
    const p = this.physics;
    const projectedZ = -(length / 2) * 0.91;
    const beforeBounce = Math.max(0, (ball.vy + Math.sqrt(ball.vy ** 2 + 2 * p.gravity * Math.max(0, ball.y - p.ballRadius))) / p.gravity);
    const atBounceZ = ball.z + ball.vz * beforeBounce;
    const beforeTarget = (projectedZ - ball.z) / ball.vz;
    const time = beforeTarget <= beforeBounce ? beforeTarget : beforeBounce + (projectedZ - atBounceZ) / (ball.vz * bounce.friction);
    const x = ball.x + ball.vx * (Math.min(time, beforeBounce) + Math.max(0, time - beforeBounce) * bounce.friction);
    return { x: clamp(x, -widthSingles * 0.63, widthSingles * 0.63), z: projectedZ, aim: (this.random() * 2 - 1) * 0.68 };
  }

  canHit(index) {
    const b = this.state.ball;
    const p = this.physics;
    if (b.hitter === index || b.z * side(index) <= 0 || (b.serve && !b.bounces)) return false;
    const player = this.state.players[index];
    return b.y <= p.maxContactHeight && b.y >= 0.12 &&
      Math.hypot(b.x - player.x, b.z - player.z) <= p.reach;
  }

  step(input = {}) {
    const s = this.state;
    if (!['ready', 'toss', 'rally'].includes(s.phase)) return;
    const { x = 0, z = 0, shot, charge = false } = input;
    s.tick++;
    s.phaseTime += this.dt;
    for (const player of s.players) {
      player.swing = Math.max(0, player.swing - this.dt);
      if (this.rules.stamina.enabled) player.stamina = Math.min(1, player.stamina + this.rules.stamina.regenPerSecond * this.dt);
    }
    if (charge) s.power = Math.min(1, s.power + this.dt * 1000 / this.calibration.chargeWindowMs);
    if (!charge && !shot && s.phase !== 'toss') s.power = Math.max(0, s.power - this.dt * 0.95);
    const playerSpeed = this.physics.playerSpeed * this.court.traction * (0.72 + s.players[0].stamina * 0.28);
    if (s.phase === 'ready') {
      const server = s.score.server;
      if (server === 0) {
        this.move(0, x, 0, playerSpeed * 0.55);
        const left = this.court.widthSingles / 2 - 0.3;
        s.players[0].x = s.serveSide * clamp(s.players[0].x * s.serveSide, 0.3, left);
        s.ball.x = s.players[0].x + 0.34;
        if (shot) this.startServe(0, shot, x, Math.max(0.55, s.power));
      } else {
        this.move(0, x, z, playerSpeed);
        if (s.phaseTime >= 0.68) this.startServe(1, 'flat', (this.random() - 0.5) * 0.75, 0.63);
      }
      return;
    }
    if (s.phase === 'toss') {
      const server = s.score.server;
      const time = Math.min(1, s.phaseTime / 0.52);
      const model = s.players[server];
      s.ball.y = 1.18 + (this.physics.serveHeight - 1.18) * time + Math.sin(Math.PI * time) * 0.72;
      if (server === 1) this.move(0, x, z, playerSpeed);
      else s.serveAim = Math.abs(x) > 0.06 ? x : s.serveAim;
      if (time === 1) {
        s.ball.x = model.x + side(server) * 0.34;
        this.launch(server, s.serveShot, s.serveAim, 0, s.servePower, true);
        s.phase = 'rally';
        s.phaseTime = 0;
      }
      return;
    }

    this.move(0, x, z, playerSpeed);
    if (shot) {
      s.pending = { shot, aim: x, depth: -z, power: Math.max(0.42, s.power), ttl: this.calibration.timingToleranceMs / 1000 };
      s.players[0].gesture = shot;
      if (!s.players[0].swing) s.players[0].swing = 0.16;
    }
    if (s.pending) {
      const swing = s.pending;
      if (this.canHit(0)) {
        this.launch(0, swing.shot, swing.aim, swing.depth, swing.power);
        s.pending = null;
      } else {
        swing.ttl -= this.dt;
        if (swing.ttl < 0) s.pending = null;
      }
    }
    const ball = s.ball;
    const ai = s.players[1];
    if (ball.hitter === 0 && ball.age >= this.physics.aiReaction) {
      if (!s.aiPlan) s.aiPlan = this.intercept();
      const plan = s.aiPlan;
      // Track the actual position when the ball approaches the contact zone.
      const close = ball.z < -this.court.length * 0.22;
      const targetX = close ? ball.x : plan.x;
      const targetZ = close ? clamp(ball.z, -this.court.length / 2 - 1.6, -this.court.length * 0.30) : plan.z;
      this.move(1, clamp((targetX - ai.x) * 2, -1, 1), clamp((targetZ - ai.z) * 2, -1, 1), this.physics.aiSpeed * this.court.traction);
      if (this.canHit(1)) {
        const aim = plan.aim + (this.random() - 0.5) * this.physics.aiError;
        this.launch(1, s.rally % 4 === 0 ? 'slice' : 'topspin', aim, -0.14, 0.47);
      }
    } else {
      this.move(1, clamp(-ai.x * 0.35, -0.6, 0.6), 0, this.physics.aiSpeed * 0.55);
    }
    this.progressBall();
  }
}
