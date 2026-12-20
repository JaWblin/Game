/* ==========================================================================
   흥트 다이스 (Heungt Dice) - Firebase RTDB 네트워크 · 방 · 자동 관전 컨트롤러
   - 방 대기실 최대 2명(p1/p2) 고정, 게임 시작 후 또는 정원 초과 시 코드 입장자는 자동 관전
   - 온라인 1:1 / AI 대전(초보·중급·고급 봇) / 한 기기 2인 대전 지원
   - 온라인 경기 중 상대 이탈/연결 끊김 시 즉시 경기 종료 처리 ("튕기면 그냥 끝")
   - cupPose / emote 를 별도 경량 리스너로 분리해 드래그/렌더링 끊김 원천 차단
   ========================================================================== */
(function (global) {
  'use strict';

  const DB_URL = 'https://jawblin-default-rtdb.asia-southeast1.firebasedatabase.app';
  const ROOMS_ROOT = 'ssagwa_rankings/heungtdice_rooms';

  function genUid() {
    return 'u_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
  }

  function genCode() {
    return String(Math.floor(1000 + Math.random() * 9000));
  }

  const BOT_LABELS = {
    easy: '초보 봇',
    normal: '중급 봇',
    hard: '고급 봇'
  };

  function normalizeScoreMap(raw) {
    const Engine = global.HeungtdiceEngine;
    const out = {};
    const cats = Engine ? Engine.ALL_CATEGORIES : [];
    cats.forEach(c => {
      const v = raw && raw[c.id];
      out[c.id] = (typeof v === 'number' && !Number.isNaN(v)) ? v : null;
    });
    return out;
  }

  function normalizeState(raw) {
    const s = raw || {};
    const dice = Array.isArray(s.dice) && s.dice.length === 5
      ? s.dice.map(n => (n >= 1 && n <= 6 ? n : 1))
      : [1, 1, 1, 1, 1];
    const held = Array.isArray(s.held) && s.held.length === 5
      ? s.held.map(Boolean)
      : [false, false, false, false, false];
    const rawScores = Array.isArray(s.scores) ? s.scores : [];
    const scores = [
      normalizeScoreMap(rawScores[0] || {}),
      normalizeScoreMap(rawScores[1] || {})
    ];
    return {
      round: typeof s.round === 'number' ? s.round : 1,
      turnIndex: typeof s.turnIndex === 'number' ? s.turnIndex : 0,
      rollsUsed: typeof s.rollsUsed === 'number' ? s.rollsUsed : 0,
      dice,
      held,
      scores,
      phase: s.phase || 'lobby', // 'lobby' | 'playing' | 'finished'
      winnerIndex: typeof s.winnerIndex === 'number' ? s.winnerIndex : -1,
      abortedReason: s.abortedReason || '',
      turnStartedAt: typeof s.turnStartedAt === 'number' ? s.turnStartedAt : Date.now(),
      rollSeq: typeof s.rollSeq === 'number' ? s.rollSeq : 0,
      scoreSeq: typeof s.scoreSeq === 'number' ? s.scoreSeq : 0,
      lastRoll: s.lastRoll || null,
      lastScore: s.lastScore || null
    };
  }

  function normalizeRoom(raw, code) {
    if (!raw) return null;
    const players = raw.players || {};
    const settings = raw.settings || {};
    const spectators = raw.spectators || {};
    const spectatorList = Object.keys(spectators).map(k => ({
      uid: k,
      name: (spectators[k] && spectators[k].name) || '관전자'
    }));

    return {
      code: raw.code || code || '',
      hostUid: raw.hostUid || '',
      createdAt: raw.createdAt || Date.now(),
      settings: {
        mode: settings.mode || 'online', // 'online' | 'ai' | 'local2p'
        botLevel: settings.botLevel || 'normal', // 'easy' | 'normal' | 'hard'
        timeLimit: typeof settings.timeLimit === 'number' ? settings.timeLimit : 60,
        p2LocalName: settings.p2LocalName || '플레이어 2'
      },
      players: {
        p1: players.p1 ? {
          uid: players.p1.uid || '',
          name: players.p1.name || '플레이어 1',
          isBot: !!players.p1.isBot,
          botLevel: players.p1.botLevel || '',
          online: players.p1.online !== false
        } : null,
        p2: players.p2 ? {
          uid: players.p2.uid || '',
          name: players.p2.name || '플레이어 2',
          isBot: !!players.p2.isBot,
          botLevel: players.p2.botLevel || '',
          online: players.p2.online !== false
        } : null
      },
      spectators: spectatorList,
      spectatorCount: spectatorList.length,
      state: normalizeState(raw.state)
    };
  }

  // Firebase 저장 시 null이 사라지지 않도록 -1 센티넬 인코딩/복원 불필요(정규화가 null 복원),
  // 단 빈 객체 제거 방지용 마커 유지
  function sanitizeScoresForDb(scoresArr) {
    return scoresArr.map(sc => {
      const copy = { _init: true };
      Object.keys(sc || {}).forEach(k => {
        if (typeof sc[k] === 'number') copy[k] = sc[k];
      });
      return copy;
    });
  }

  class HeungtdiceNetwork {
    constructor() {
      this.db = null;
      this.onlineAvailable = false;
      this.uid = this._loadOrCreateUid();
      this.code = null;
      this.role = 'none'; // 'p1' | 'p2' | 'spectator' | 'none'
      this.isLocalFallback = false;
      this.localRoom = null;

      this._roomRef = null;
      this._cupRef = null;
      this._emoteRef = null;
      this._lastStructSig = '';
      this._lastEmoteSeq = 0;

      this.onRoomUpdate = () => {};
      this.onCupPose = () => {};
      this.onEmote = () => {};
      this.onError = () => {};

      this._initFirebase();
    }

    _loadOrCreateUid() {
      try {
        let u = sessionStorage.getItem('heungtdice_uid');
        if (!u) {
          u = genUid();
          sessionStorage.setItem('heungtdice_uid', u);
        }
        return u;
      } catch (_) {
        return genUid();
      }
    }

    _initFirebase() {
      try {
        if (typeof firebase !== 'undefined' && firebase.initializeApp) {
          if (!firebase.apps || firebase.apps.length === 0) {
            firebase.initializeApp({ databaseURL: DB_URL });
          }
          this.db = firebase.database();
          this.onlineAvailable = true;
        }
      } catch (_) {
        this.onlineAvailable = false;
      }
    }

    getMyPlayerIndex() {
      if (this.role === 'p1') return 0;
      if (this.role === 'p2') return 1;
      return -1;
    }

    isHost(room) {
      return !!(room && room.hostUid === this.uid);
    }

    // -----------------------------------------------------------------------
    // 방 만들기 (항상 방 생성 후 로비 진입 — 솔플 AI/로컬 2P/온라인 1:1 모두 동일)
    // -----------------------------------------------------------------------
    async createRoom(nickname) {
      await this.leaveRoom();
      const name = (nickname || '').trim().slice(0, 12) || 'zl존흥진';
      const code = genCode();
      const initState = {
        round: 1,
        turnIndex: 0,
        rollsUsed: 0,
        dice: [1, 2, 3, 4, 5],
        held: [false, false, false, false, false],
        scores: sanitizeScoresForDb([{}, {}]),
        phase: 'lobby',
        winnerIndex: -1,
        abortedReason: '',
        turnStartedAt: Date.now(),
        rollSeq: 0,
        scoreSeq: 0
      };

      const payload = {
        code,
        hostUid: this.uid,
        createdAt: Date.now(),
        settings: {
          mode: 'ai',
          botLevel: 'normal',
          timeLimit: 60,
          p2LocalName: '플레이어 2'
        },
        players: {
          p1: {
            uid: this.uid,
            name,
            isBot: false,
            online: true
          }
        },
        state: initState
      };

      if (this.onlineAvailable && this.db) {
        try {
          const ref = this.db.ref(`${ROOMS_ROOT}/${code}`);
          await ref.set(payload);
          this.code = code;
          this.role = 'p1';
          this.isLocalFallback = false;
          this._bindRoomListeners(code);
          // 온라인 연결 끊김 시 자동 offline 마킹
          ref.child('players/p1/online').onDisconnect().set(false);
          return { ok: true, code, role: 'p1' };
        } catch (err) {
          // 오프라인 폴백
        }
      }

      // Firebase 연결 불가 시 로컬 폴백 (AI 대전·로컬 2P는 100% 동작)
      this.isLocalFallback = true;
      this.code = code;
      this.role = 'p1';
      this.localRoom = normalizeRoom(payload, code);
      this._emitLocalRoom();
      return { ok: true, code, role: 'p1', localFallback: true };
    }

    // -----------------------------------------------------------------------
    // 4자리 코드 입장 (대기실 2명 미만이면 p2 참가, 이미 2명이거나 게임 중이면 자동 관전!)
    // -----------------------------------------------------------------------
    async joinRoom(codeInput, nickname) {
      const code = String(codeInput || '').replace(/\D/g, '').slice(0, 4);
      if (code.length !== 4) {
        return { ok: false, error: '4자리 방 코드를 입력해 주세요.' };
      }
      if (!this.onlineAvailable || !this.db) {
        return { ok: false, error: '온라인 서버에 연결할 수 없습니다. 잠시 후 다시 시도해 주세요.' };
      }

      await this.leaveRoom();
      const name = (nickname || '').trim().slice(0, 12) || 'zl존흥진';
      const ref = this.db.ref(`${ROOMS_ROOT}/${code}`);
      const snap = await ref.once('value');
      if (!snap.exists()) {
        return { ok: false, error: `방 코드 #${code} 를 찾을 수 없습니다.` };
      }

      const raw = snap.val();
      const room = normalizeRoom(raw, code);

      // 이미 대기실이 꽉 찼거나(2명) 게임이 이미 진행/종료 중이면 → 자동 관전 모드!
      const canJoinAsP2 = (
        room.state.phase === 'lobby' &&
        room.settings.mode === 'online' &&
        !room.players.p2
      );

      if (canJoinAsP2) {
        await ref.child('players/p2').set({
          uid: this.uid,
          name,
          isBot: false,
          online: true
        });
        ref.child('players/p2/online').onDisconnect().set(false);
        this.role = 'p2';
      } else {
        // 자동 관전 입장
        await ref.child(`spectators/${this.uid}`).set({
          name,
          joinedAt: Date.now()
        });
        ref.child(`spectators/${this.uid}`).onDisconnect().remove();
        this.role = 'spectator';
      }

      this.code = code;
      this.isLocalFallback = false;
      this._bindRoomListeners(code);
      return { ok: true, code, role: this.role };
    }

    // -----------------------------------------------------------------------
    // 리스너 바인딩 (방 메인 상태 / 컵 흔들기 / 이모티콘 분리!)
    // -----------------------------------------------------------------------
    _bindRoomListeners(code) {
      this._unbindListeners();
      this._lastStructSig = '';
      this._lastEmoteSeq = 0;

      const base = `${ROOMS_ROOT}/${code}`;
      this._roomRef = this.db.ref(base);
      this._cupRef = this.db.ref(`${base}/cupPose`);
      this._emoteRef = this.db.ref(`${base}/emote`);

      this._roomRef.on('value', (snap) => {
        try {
          if (!snap.exists()) {
            this.onRoomUpdate(null);
            return;
          }
          const raw = snap.val();
          const room = normalizeRoom(raw, code);
          // cupPose/emote 변경만으로는 메인 DOM을 재렌더링하지 않도록 구조 시그니처 비교
          const sigObj = {
            settings: room.settings,
            players: room.players,
            spectatorCount: room.spectatorCount,
            state: room.state
          };
          const sig = JSON.stringify(sigObj);
          if (sig === this._lastStructSig) return;
          this._lastStructSig = sig;
          this.onRoomUpdate(room);
        } catch (err) {
          console.error('[HeungtdiceNet] room update error:', err);
        }
      });

      this._cupRef.on('value', (snap) => {
        try {
          const val = snap.val();
          if (!val || val.uid === this.uid) return;
          this.onCupPose(val);
        } catch (_) {}
      });

      this._emoteRef.on('value', (snap) => {
        try {
          const val = snap.val();
          if (!val || !val.seq || val.seq <= this._lastEmoteSeq) return;
          this._lastEmoteSeq = val.seq;
          this.onEmote(val);
        } catch (_) {}
      });
    }

    _unbindListeners() {
      if (this._roomRef) { this._roomRef.off(); this._roomRef = null; }
      if (this._cupRef) { this._cupRef.off(); this._cupRef = null; }
      if (this._emoteRef) { this._emoteRef.off(); this._emoteRef = null; }
    }

    _emitLocalRoom() {
      if (!this.localRoom) return;
      const clone = JSON.parse(JSON.stringify(this.localRoom));
      this.onRoomUpdate(clone);
    }

    // -----------------------------------------------------------------------
    // 로비 설정 변경 & 게임 시작 / 재대결
    // -----------------------------------------------------------------------
    async updateSettings(patch) {
      if (!this.code) return;
      if (this.isLocalFallback && this.localRoom) {
        Object.assign(this.localRoom.settings, patch);
        this._emitLocalRoom();
        return;
      }
      if (!this.db) return;
      await this.db.ref(`${ROOMS_ROOT}/${this.code}/settings`).update(patch);
    }

    async startMatch(room) {
      if (!this.code || !room) return;
      const mode = room.settings.mode;
      const botLevel = room.settings.botLevel || 'normal';
      const botName = BOT_LABELS[botLevel] || '중급 봇';

      let p2 = room.players.p2;
      if (mode === 'ai') {
        p2 = {
          uid: 'bot_' + botLevel,
          name: botName,
          isBot: true,
          botLevel,
          online: true
        };
      } else if (mode === 'local2p') {
        p2 = {
          uid: 'local_p2',
          name: (room.settings.p2LocalName || '').trim().slice(0, 12) || '플레이어 2',
          isBot: false,
          online: true
        };
      } else if (!p2) {
        return; // 온라인 1:1은 2명이 모였을 때만 시작
      }

      const fresh = {
        round: 1,
        turnIndex: 0,
        rollsUsed: 0,
        dice: [1, 2, 3, 4, 5],
        held: [false, false, false, false, false],
        scores: sanitizeScoresForDb([{}, {}]),
        phase: 'playing',
        winnerIndex: -1,
        abortedReason: '',
        turnStartedAt: Date.now(),
        rollSeq: 0,
        scoreSeq: 0,
        lastRoll: null,
        lastScore: null
      };

      if (this.isLocalFallback && this.localRoom) {
        this.localRoom.players.p2 = p2;
        this.localRoom.state = normalizeState(fresh);
        this._emitLocalRoom();
        return;
      }

      await this.db.ref(`${ROOMS_ROOT}/${this.code}`).update({
        'players/p2': p2,
        state: fresh
      });
    }

    // -----------------------------------------------------------------------
    // 게임 상태 업데이트 (굴림 완료, HOLD 토글, 점수 확정, 튕김 종료)
    // -----------------------------------------------------------------------
    async pushRollResult(state, rollPayload) {
      if (!this.code) return;
      const nextRollSeq = (state.rollSeq || 0) + 1;
      const nextRollsUsed = Math.min(3, (state.rollsUsed || 0) + 1);
      // 3번째 굴림 완료 시 모든 주사위 자동 HOLD
      const nextHeld = nextRollsUsed >= 3 ? [true, true, true, true, true] : state.held.slice();

      const patch = {
        dice: rollPayload.faces.slice(),
        held: nextHeld,
        rollsUsed: nextRollsUsed,
        rollSeq: nextRollSeq,
        lastRoll: {
          seq: nextRollSeq,
          byIdx: state.turnIndex,
          faces: rollPayload.faces.slice(),
          unheldIndices: rollPayload.unheldIndices || [0, 1, 2, 3, 4],
          frames: rollPayload.frames || []
        }
      };

      if (this.isLocalFallback && this.localRoom) {
        Object.assign(this.localRoom.state, patch);
        this._emitLocalRoom();
        return;
      }
      await this.db.ref(`${ROOMS_ROOT}/${this.code}/state`).update(patch);
    }

    async pushHeldUpdate(heldArr) {
      if (!this.code) return;
      const clean = heldArr.slice(0, 5).map(Boolean);
      if (this.isLocalFallback && this.localRoom) {
        this.localRoom.state.held = clean;
        this._emitLocalRoom();
        return;
      }
      await this.db.ref(`${ROOMS_ROOT}/${this.code}/state/held`).set(clean);
    }

    async pushScoreCommit(currentState, catId) {
      if (!this.code || !currentState || currentState.phase !== 'playing') return null;
      if ((currentState.rollsUsed || 0) < 1) return null;
      const Engine = global.HeungtdiceEngine;
      const pIdx = currentState.turnIndex;
      const curScoreMap = currentState.scores[pIdx] || {};
      if (typeof curScoreMap[catId] === 'number') return null;

      const prevBonus = Engine.computeTotals(curScoreMap).bonus;
      const points = Engine.scoreCategory(currentState.dice, catId);
      const comboId = Engine.detectSpecialCombo(currentState.dice, catId) || '';

      const nextScores = [
        Object.assign({}, currentState.scores[0]),
        Object.assign({}, currentState.scores[1])
      ];
      nextScores[pIdx][catId] = points;

      const t0 = Engine.computeTotals(nextScores[0]);
      const t1 = Engine.computeTotals(nextScores[1]);
      const afterBonus = (pIdx === 0 ? t0 : t1).bonus;
      const bonusJustHit = prevBonus === 0 && afterBonus === 35;

      const isFinished = t0.filledCount >= 12 && t1.filledCount >= 12;
      let winnerIndex = -1;
      if (isFinished) {
        if (t0.total > t1.total) winnerIndex = 0;
        else if (t1.total > t0.total) winnerIndex = 1;
        else winnerIndex = 2; // 무승부
      }

      const nextTurnIndex = isFinished ? pIdx : (pIdx === 0 ? 1 : 0);
      const nextRound = isFinished
        ? 12
        : (pIdx === 1 ? Math.min(12, (currentState.round || 1) + 1) : (currentState.round || 1));

      const nextScoreSeq = (currentState.scoreSeq || 0) + 1;
      const ns = {
        round: nextRound,
        turnIndex: nextTurnIndex,
        rollsUsed: isFinished ? currentState.rollsUsed : 0,
        dice: currentState.dice.slice(),
        held: [false, false, false, false, false],
        scores: nextScores,
        phase: isFinished ? 'finished' : 'playing',
        winnerIndex,
        abortedReason: '',
        turnStartedAt: Date.now(),
        rollSeq: currentState.rollSeq || 0,
        scoreSeq: nextScoreSeq,
        lastRoll: currentState.lastRoll || null,
        lastScore: {
          seq: nextScoreSeq,
          playerIdx: pIdx,
          catId,
          points,
          bonusJustHit,
          comboId
        }
      };

      if (this.isLocalFallback && this.localRoom) {
        this.localRoom.state = normalizeState(ns);
        this._emitLocalRoom();
        return ns.lastScore;
      }

      const dbState = Object.assign({}, ns, {
        scores: sanitizeScoresForDb(ns.scores)
      });
      await this.db.ref(`${ROOMS_ROOT}/${this.code}/state`).set(dbState);
      return ns.lastScore;
    }

    /** 온라인 상대방 연결 끊김/이탈 시 경기 즉시 종료 ("튕기면 그냥 끝") */
    async abortMatchDueToDisconnect(reasonText, winnerIndex) {
      if (!this.code) return;
      const patch = {
        phase: 'finished',
        winnerIndex: typeof winnerIndex === 'number' ? winnerIndex : -1,
        abortedReason: reasonText || '상대방의 연결이 끊어져 경기가 종료되었습니다.'
      };
      if (this.isLocalFallback && this.localRoom) {
        Object.assign(this.localRoom.state, patch);
        this._emitLocalRoom();
        return;
      }
      await this.db.ref(`${ROOMS_ROOT}/${this.code}/state`).update(patch);
    }

    /** 가죽 컵 흔들기 실시간 브로드캐스트 (경량 독립 경로) */
    sendCupPose(pose) {
      if (!this.code || this.isLocalFallback || !this.db) return;
      this.db.ref(`${ROOMS_ROOT}/${this.code}/cupPose`).set({
        uid: this.uid,
        dx: pose.dx || 0,
        dy: pose.dy || 0,
        shaking: !!pose.shaking,
        ts: Date.now()
      }).catch(() => {});
    }

    /** 이모티콘 전송 (경량 독립 경로 + 로컬 즉시 표시) */
    sendEmote(byIdx, byName, emoteId) {
      const payload = {
        seq: Date.now(),
        byIdx,
        byName,
        emoteId,
        uid: this.uid
      };
      if (this.isLocalFallback || !this.db || !this.code) {
        this.onEmote(payload);
        return;
      }
      this.db.ref(`${ROOMS_ROOT}/${this.code}/emote`).set(payload).catch(() => {});
    }

    /** 방 나가기 (경기 중 나가면 상대에게 연결 종료 알림) */
    async leaveRoom() {
      const prevCode = this.code;
      const prevRole = this.role;
      this._unbindListeners();
      this.code = null;
      this.role = 'none';
      this.localRoom = null;
      this.isLocalFallback = false;

      if (!prevCode || !this.db) return;
      try {
        const ref = this.db.ref(`${ROOMS_ROOT}/${prevCode}`);
        if (prevRole === 'spectator') {
          await ref.child(`spectators/${this.uid}`).remove();
        } else if (prevRole === 'p1' || prevRole === 'p2') {
          await ref.child(`players/${prevRole}/online`).set(false);
        }
      } catch (_) {}
    }
  }

  global.HeungtdiceNet = new HeungtdiceNetwork();
})(typeof window !== 'undefined' ? window : globalThis);
