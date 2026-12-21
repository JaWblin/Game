/* ==========================================================================
   흥 아레나 (HEUNG ARENA) - Firebase RTDB 실시간 멀티플레이 + 관전 + 오프라인 폴백
   - 방 생성 (클래식 2~4인 / 듀얼 2인, 타이머 30초/60초/무제한)
   - 대기실 선착순 10종 동물 아바타 선택(중복 불가), AI 봇 추가·제거
   - 방 코드 입장 (빈자리 입장 / 정원 초과·진행 중이면 자동 관전자 입장)
   - 하스스톤식 이모티콘 전용 경량 스트림
   ========================================================================== */
(function (global) {
  'use strict';

  const DB_URL = 'https://jawblin-default-rtdb.asia-southeast1.firebasedatabase.app';
  const ROOMS_ROOT = 'ssagwa_rankings/heungarena_rooms';

  const BOT_LABELS = { easy: '초급 봇', normal: '중급 봇', hard: '고급 봇' };

  function genUid() {
    return 'ha_' + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
  }

  function genCode() {
    return String(Math.floor(1000 + Math.random() * 9000));
  }

  function toArray(val, fixedLen) {
    if (Array.isArray(val)) {
      if (typeof fixedLen === 'number') {
        const out = new Array(fixedLen).fill(null);
        for (let i = 0; i < Math.min(fixedLen, val.length); i++) out[i] = val[i] === undefined ? null : val[i];
        return out;
      }
      return val.slice();
    }
    if (val && typeof val === 'object') {
      if (typeof fixedLen === 'number') {
        const out = new Array(fixedLen).fill(null);
        Object.keys(val).forEach(k => {
          const idx = Number(k);
          if (!Number.isNaN(idx) && idx >= 0 && idx < fixedLen) out[idx] = val[k];
        });
        return out;
      }
      return Object.keys(val).sort((a, b) => Number(a) - Number(b)).map(k => val[k]);
    }
    return typeof fixedLen === 'number' ? new Array(fixedLen).fill(null) : [];
  }

  function normalizeGameState(raw) {
    if (!raw) return null;
    const Engine = global.HeungArenaEngine;
    const mode = raw.mode === 'duel' ? 'duel' : 'classic';
    const visibleCnt = mode === 'duel' ? { 1: 5, 2: 4, 3: 3 } : { 1: 4, 2: 4, 3: 4 };

    const players = toArray(raw.players).filter(Boolean).map((p, idx) => ({
      idx,
      uid: p.uid || `p${idx}`,
      name: p.name || `플레이어 ${idx + 1}`,
      avatarId: typeof p.avatarId === 'number' ? p.avatarId : idx,
      isBot: !!p.isBot,
      botLevel: p.botLevel || 'normal',
      cores: Object.assign(Engine ? Engine.emptyCoreMap() : {}, p.cores || {}),
      cards: toArray(p.cards).filter(Boolean),
      reserved: toArray(p.reserved).filter(Boolean),
      guardians: toArray(p.guardians).filter(Boolean),
      privileges: typeof p.privileges === 'number' ? p.privileges : 0,
      guardiansClaimed: typeof p.guardiansClaimed === 'number' ? p.guardiansClaimed : 0
    }));

    const decks = {
      1: toArray(raw.decks && raw.decks[1]).filter(Boolean),
      2: toArray(raw.decks && raw.decks[2]).filter(Boolean),
      3: toArray(raw.decks && raw.decks[3]).filter(Boolean)
    };
    const market = {
      1: toArray(raw.market && raw.market[1], visibleCnt[1]),
      2: toArray(raw.market && raw.market[2], visibleCnt[2]),
      3: toArray(raw.market && raw.market[3], visibleCnt[3])
    };

    return {
      mode,
      phase: raw.phase || 'playing',
      round: typeof raw.round === 'number' ? raw.round : 1,
      turnIndex: typeof raw.turnIndex === 'number' ? raw.turnIndex : 0,
      turnSeq: typeof raw.turnSeq === 'number' ? raw.turnSeq : 1,
      turnStartedAt: typeof raw.turnStartedAt === 'number' ? raw.turnStartedAt : Date.now(),
      timeLimit: typeof raw.timeLimit === 'number' ? raw.timeLimit : 60,
      players,
      decks,
      market,
      guardians: toArray(raw.guardians).filter(Boolean),
      bank: Object.assign(Engine ? Engine.emptyCoreMap() : {}, raw.bank || {}),
      grid: mode === 'duel' ? toArray(raw.grid, 25) : [],
      bag: toArray(raw.bag).filter(Boolean),
      privilegesPool: typeof raw.privilegesPool === 'number' ? raw.privilegesPool : 0,
      mainActionDone: !!raw.mainActionDone,
      extraTurn: !!raw.extraTurn,
      finalRound: !!raw.finalRound,
      winnerIndices: toArray(raw.winnerIndices).filter(v => typeof v === 'number'),
      winReason: raw.winReason || '',
      pendingQueue: toArray(raw.pendingQueue).filter(Boolean),
      logs: toArray(raw.logs).filter(Boolean),
      logSeq: typeof raw.logSeq === 'number' ? raw.logSeq : 0,
      eventSeq: typeof raw.eventSeq === 'number' ? raw.eventSeq : 0,
      lastEvent: raw.lastEvent || null
    };
  }

  function normalizeRoom(raw, code) {
    if (!raw) return null;
    const settings = raw.settings || {};
    const mode = settings.mode === 'duel' ? 'duel' : 'classic';
    const maxSeats = mode === 'duel' ? 2 : 4;
    const seats = toArray(raw.seats, maxSeats).map(s => s ? {
      uid: s.uid || '',
      name: s.name || '플레이어',
      avatarId: typeof s.avatarId === 'number' ? s.avatarId : 0,
      isBot: !!s.isBot,
      botLevel: s.botLevel || 'normal',
      online: s.online !== false
    } : null);

    const specMap = raw.spectators || {};
    const spectators = Object.keys(specMap).map(k => ({
      uid: k,
      name: (specMap[k] && specMap[k].name) || '관전자'
    }));

    return {
      code: raw.code || code || '',
      hostUid: raw.hostUid || '',
      phase: raw.phase || 'lobby', // 'lobby' | 'playing' | 'finished'
      createdAt: raw.createdAt || Date.now(),
      settings: {
        mode,
        timeLimit: typeof settings.timeLimit === 'number' ? settings.timeLimit : 60
      },
      seats,
      spectators,
      spectatorCount: spectators.length,
      game: raw.game ? normalizeGameState(raw.game) : null
    };
  }

  function firstFreeAvatar(seats) {
    const used = new Set((seats || []).filter(Boolean).map(s => s.avatarId));
    for (let i = 0; i < 10; i++) {
      if (!used.has(i)) return i;
    }
    return 0;
  }

  // Firebase RTDB는 undefined를 싫어하므로 JSON 라운드트립으로 정화
  function sanitizeForDb(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  const Net = {
    uid: genUid(),
    code: '',
    role: 'none', // 'player' | 'spectator' | 'none'
    mySeatIndex: -1,
    offlineMode: false,
    db: null,
    roomRef: null,
    emoteRef: null,
    localRoom: null,
    onRoomUpdate: () => {},
    onEmote: () => {},

    initFirebase() {
      if (this.db) return true;
      try {
        if (global.firebase && global.firebase.database) {
          if (!global.firebase.apps || !global.firebase.apps.length) {
            global.firebase.initializeApp({ databaseURL: DB_URL });
          }
          this.db = global.firebase.database();
          this.offlineMode = false;
          return true;
        }
      } catch (err) {
        console.warn('[HeungArenaNet] Firebase init fallback to offline:', err);
      }
      this.offlineMode = true;
      return false;
    },

    isHost(room) {
      return !!(room && room.hostUid === this.uid);
    },

    getMyPlayerIndex(room) {
      if (!room || this.role !== 'player') return -1;
      if (room.game && Array.isArray(room.game.players)) {
        return room.game.players.findIndex(p => p.uid === this.uid);
      }
      return (room.seats || []).findIndex(s => s && s.uid === this.uid);
    },

    async createRoom(nickname, mode, timeLimit) {
      this.initFirebase();
      await this.leaveRoom();

      const cleanNick = (nickname || 'zl존흥진').trim().slice(0, 12) || 'zl존흥진';
      const chosenMode = mode === 'duel' ? 'duel' : 'classic';
      const maxSeats = chosenMode === 'duel' ? 2 : 4;
      const code = genCode();
      const seats = new Array(maxSeats).fill(null);
      seats[0] = {
        uid: this.uid,
        name: cleanNick,
        avatarId: 0,
        isBot: false,
        botLevel: '',
        online: true
      };
      // 기본으로 2번 자리에 중급 봇 1명 배치해 즉시 솔플 시작도 편하게!
      seats[1] = {
        uid: 'bot_' + genUid(),
        name: BOT_LABELS.normal,
        avatarId: 5,
        isBot: true,
        botLevel: 'normal',
        online: true
      };

      const roomObj = {
        code,
        hostUid: this.uid,
        phase: 'lobby',
        createdAt: Date.now(),
        settings: {
          mode: chosenMode,
          timeLimit: typeof timeLimit === 'number' ? timeLimit : 60
        },
        seats,
        spectators: {},
        game: null
      };

      this.code = code;
      this.role = 'player';
      this.mySeatIndex = 0;

      if (this.offlineMode) {
        this.localRoom = normalizeRoom(roomObj, code);
        this.onRoomUpdate(this.localRoom);
        return { ok: true, code };
      }

      try {
        this.roomRef = this.db.ref(`${ROOMS_ROOT}/${code}`);
        await this.roomRef.set(sanitizeForDb(roomObj));
        this.roomRef.child('seats/0/online').onDisconnect().set(false);
        this._attachListeners(code);
        return { ok: true, code };
      } catch (err) {
        console.warn('[HeungArenaNet] DB write failed, fallback offline:', err);
        this.offlineMode = true;
        this.localRoom = normalizeRoom(roomObj, code);
        this.onRoomUpdate(this.localRoom);
        return { ok: true, code };
      }
    },

    async joinRoom(rawCode, nickname) {
      this.initFirebase();
      const code = String(rawCode || '').replace(/\D/g, '').slice(0, 4);
      if (code.length !== 4) return { ok: false, error: '4자리 방 코드를 입력해 주세요.' };
      if (this.offlineMode) return { ok: false, error: '오프라인 상태에서는 온라인 방에 입장할 수 없습니다.' };

      const cleanNick = (nickname || 'zl존흥진').trim().slice(0, 12) || 'zl존흥진';
      const ref = this.db.ref(`${ROOMS_ROOT}/${code}`);
      const snap = await ref.once('value');
      const data = snap.val();
      if (!data) return { ok: false, error: `방 코드 #${code} 를 찾을 수 없습니다.` };

      await this.leaveRoom();
      const room = normalizeRoom(data, code);
      this.code = code;
      this.roomRef = ref;

      // 대기실 & 빈자리 있으면 플레이어 입장 (또는 봇 자리가 아닌 진짜 빈자리 우선; 봇만 있고 사람 자리 필요하면 빈자리)
      if (room.phase === 'lobby') {
        const emptyIdx = room.seats.findIndex(s => !s);
        if (emptyIdx >= 0) {
          const avId = firstFreeAvatar(room.seats);
          const seatObj = {
            uid: this.uid,
            name: cleanNick,
            avatarId: avId,
            isBot: false,
            botLevel: '',
            online: true
          };
          await ref.child(`seats/${emptyIdx}`).set(seatObj);
          ref.child(`seats/${emptyIdx}/online`).onDisconnect().set(false);
          this.role = 'player';
          this.mySeatIndex = emptyIdx;
          this._attachListeners(code);
          return { ok: true, role: 'player' };
        }
      }

      // 이미 게임 중이거나 정원 가득 → 자동 관전자 입장!
      this.role = 'spectator';
      this.mySeatIndex = -1;
      await ref.child(`spectators/${this.uid}`).set({ name: cleanNick, joinedAt: Date.now() });
      ref.child(`spectators/${this.uid}`).onDisconnect().remove();
      this._attachListeners(code);
      return { ok: true, role: 'spectator' };
    },

    _attachListeners(code) {
      if (!this.roomRef) return;
      this.roomRef.on('value', (snap) => {
        const val = snap.val();
        if (!val) {
          this.onRoomUpdate(null);
          return;
        }
        this.onRoomUpdate(normalizeRoom(val, code));
      });

      this.emoteRef = this.roomRef.child('lastEmote');
      const joinedAt = Date.now() - 500;
      this.emoteRef.on('value', (snap) => {
        const em = snap.val();
        if (em && em.ts && em.ts >= joinedAt) {
          this.onEmote(em);
        }
      });
    },

    async updateRoomSettings(room, patch) {
      if (!room || !this.isHost(room)) return;
      const nextMode = patch.mode || room.settings.mode;
      const nextTimer = typeof patch.timeLimit === 'number' ? patch.timeLimit : room.settings.timeLimit;
      const maxSeats = nextMode === 'duel' ? 2 : 4;
      const nextSeats = new Array(maxSeats).fill(null);
      for (let i = 0; i < Math.min(maxSeats, room.seats.length); i++) {
        nextSeats[i] = room.seats[i];
      }

      if (this.offlineMode && this.localRoom) {
        this.localRoom.settings = { mode: nextMode, timeLimit: nextTimer };
        this.localRoom.seats = nextSeats;
        this.onRoomUpdate(normalizeRoom(this.localRoom, this.code));
        return;
      }
      await this.roomRef.update(sanitizeForDb({
        settings: { mode: nextMode, timeLimit: nextTimer },
        seats: nextSeats
      }));
    },

    async selectAvatar(room, avatarId) {
      if (!room || room.phase !== 'lobby' || this.role !== 'player') return { ok: false };
      const myIdx = this.getMyPlayerIndex(room);
      if (myIdx < 0) return { ok: false };
      const taken = room.seats.some((s, i) => s && i !== myIdx && s.avatarId === avatarId);
      if (taken) return { ok: false, error: '이미 다른 플레이어가 선택한 캐릭터입니다!' };

      if (this.offlineMode && this.localRoom) {
        this.localRoom.seats[myIdx].avatarId = avatarId;
        this.onRoomUpdate(normalizeRoom(this.localRoom, this.code));
        return { ok: true };
      }
      await this.roomRef.child(`seats/${myIdx}/avatarId`).set(avatarId);
      return { ok: true };
    },

    async addBotToSeat(room, seatIdx, botLevel) {
      if (!room || !this.isHost(room) || room.phase !== 'lobby') return;
      if (seatIdx <= 0 || seatIdx >= room.seats.length) return;
      const lvl = BOT_LABELS[botLevel] ? botLevel : 'normal';
      const existing = room.seats[seatIdx];
      const avId = (existing && existing.isBot) ? existing.avatarId : firstFreeAvatar(room.seats);
      const botSeat = {
        uid: (existing && existing.isBot) ? existing.uid : ('bot_' + genUid()),
        name: BOT_LABELS[lvl],
        avatarId: avId,
        isBot: true,
        botLevel: lvl,
        online: true
      };

      if (this.offlineMode && this.localRoom) {
        this.localRoom.seats[seatIdx] = botSeat;
        this.onRoomUpdate(normalizeRoom(this.localRoom, this.code));
        return;
      }
      await this.roomRef.child(`seats/${seatIdx}`).set(botSeat);
    },

    async removeSeat(room, seatIdx) {
      if (!room || !this.isHost(room) || room.phase !== 'lobby') return;
      if (seatIdx <= 0 || seatIdx >= room.seats.length) return;
      if (this.offlineMode && this.localRoom) {
        this.localRoom.seats[seatIdx] = null;
        this.onRoomUpdate(normalizeRoom(this.localRoom, this.code));
        return;
      }
      await this.roomRef.child(`seats/${seatIdx}`).remove();
    },

    async startMatch(room) {
      if (!room || !this.isHost(room)) return { ok: false, error: '방장만 시작할 수 있습니다.' };
      const activeSeats = room.seats.filter(Boolean);
      if (room.settings.mode === 'duel' && activeSeats.length !== 2) {
        return { ok: false, error: '듀얼 모드는 정확히 2명(봇 포함)이 필요합니다.' };
      }
      if (room.settings.mode === 'classic' && activeSeats.length < 2) {
        return { ok: false, error: '최소 2명 이상 모여야 시작할 수 있습니다.' };
      }

      const gameState = global.HeungArenaEngine.createInitialGameState({
        mode: room.settings.mode,
        timeLimit: room.settings.timeLimit,
        players: activeSeats
      });

      if (this.offlineMode && this.localRoom) {
        this.localRoom.phase = 'playing';
        this.localRoom.game = gameState;
        this.onRoomUpdate(normalizeRoom(this.localRoom, this.code));
        return { ok: true };
      }
      await this.roomRef.update(sanitizeForDb({
        phase: 'playing',
        game: gameState
      }));
      return { ok: true };
    },

    async pushGameState(nextGameState) {
      const nextPhase = nextGameState.phase === 'finished' ? 'finished' : 'playing';
      if (this.offlineMode && this.localRoom) {
        this.localRoom.phase = nextPhase;
        this.localRoom.game = nextGameState;
        this.onRoomUpdate(normalizeRoom(this.localRoom, this.code));
        return;
      }
      if (!this.roomRef) return;
      await this.roomRef.update(sanitizeForDb({
        phase: nextPhase,
        game: nextGameState
      }));
    },

    async returnToLobby(room) {
      if (!room || !this.isHost(room)) return;
      if (this.offlineMode && this.localRoom) {
        this.localRoom.phase = 'lobby';
        this.localRoom.game = null;
        this.onRoomUpdate(normalizeRoom(this.localRoom, this.code));
        return;
      }
      await this.roomRef.update({ phase: 'lobby', game: null });
    },

    async sendEmote(playerIdx, playerName, emoteId) {
      const payload = { playerIdx, playerName, emoteId, ts: Date.now() };
      if (this.offlineMode || !this.roomRef) {
        this.onEmote(payload);
        return;
      }
      await this.roomRef.child('lastEmote').set(payload);
    },

    async leaveRoom() {
      if (this.roomRef) {
        try {
          this.roomRef.off();
          if (this.emoteRef) this.emoteRef.off();
          if (this.role === 'spectator') {
            await this.roomRef.child(`spectators/${this.uid}`).remove();
          } else if (this.role === 'player' && this.mySeatIndex >= 0) {
            await this.roomRef.child(`seats/${this.mySeatIndex}/online`).set(false);
          }
        } catch (_) {}
      }
      this.roomRef = null;
      this.emoteRef = null;
      this.localRoom = null;
      this.code = '';
      this.role = 'none';
      this.mySeatIndex = -1;
    }
  };

  global.HeungArenaNet = Net;
})(window);
