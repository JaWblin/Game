(() => {
  'use strict';
  const B = window.HeungryuBridge;
  if (!B) return;
  const {
    DB_BASE, LIVE_ROOT, LIVE_ANSWERS_ROOT, TEACHER_PIN,
    LIVE_MAX_STUDENTS, LIVE_TEACHER_GRACE_MS, LIVE_BASE_POINTS, LIVE_SPEED_BONUS_MAX,
    LIVE_SESSION_KEY, el, state, myId,
    serverNow, sound,
    generateKkutuPair, generateSumRound, explainPair,
    escapeHtml, showToast, launchConfetti,
    stopAllLoops, bindInstantTap
  } = B;
  const rtdb = B.getRtdb();

      /* =========================================================================
         🎓 교사 라이브 큰 방 (최대 90명 동시 실시간 · 자동 입장 · 정확도 우선 점수)
         ========================================================================= */
      const liveState = {
        role: null,              // null | 'teacher' | 'student'
        optOutAuto: false,       // 학생이 직접 '← 일반 메뉴'를 눌렀을 때만 자동 직행 보류
        room: null,              // ssagwa_rankings/heungryu_live 스냅샷
        answersMap: {},          // 교사 전용: 현재 라운드 answers/{round} 실시간 맵
        answersRef: null,
        answersCb: null,
        answersRound: 0,
        teacherHeartbeat: null,
        teacherTick: null,
        rafId: null,
        mySubmittedRound: 0,
        mySubmittedChoice: null,
        lastStudentRenderKey: '',
        lastStudentDockKey: '',
        lastTeacherRenderKey: '',
        lastTeacherCtrlKey: '',
        lastRevealSoundRound: 0,
        lastAllDoneSoundRound: 0,
        lastLiveTickSec: -1
      };

      function getLiveRef(sub = '') {
        return rtdb ? rtdb.ref(sub ? `${LIVE_ROOT}/${sub}` : LIVE_ROOT) : null;
      }

      function getLiveAnsRef(sub = '') {
        return rtdb ? rtdb.ref(sub ? `${LIVE_ANSWERS_ROOT}/${sub}` : LIVE_ANSWERS_ROOT) : null;
      }

      function saveLiveSession(data) {
        try {
          if (!data) sessionStorage.removeItem(LIVE_SESSION_KEY);
          else sessionStorage.setItem(LIVE_SESSION_KEY, JSON.stringify({ ...data, ts: Date.now() }));
        } catch {}
      }

      function loadLiveSession() {
        try {
          const raw = sessionStorage.getItem(LIVE_SESSION_KEY);
          return raw ? JSON.parse(raw) : null;
        } catch { return null; }
      }

      function isLiveRoomAlive(room) {
        if (!room || !room.active) return false;
        const now = serverNow();
        if (room.teacherOnline === false && room.teacherDisconnectedAt && (now - room.teacherDisconnectedAt >= LIVE_TEACHER_GRACE_MS)) {
          return false;
        }
        if (room.teacherHeartbeat && (now - room.teacherHeartbeat >= LIVE_TEACHER_GRACE_MS + 25000)) {
          return false;
        }
        return true;
      }

      function getLiveRanking(studentsMap) {
        return Object.values(studentsMap || {})
          .filter(s => s && s.id)
          .sort((a, b) => {
            if ((b.correctCount || 0) !== (a.correctCount || 0)) return (b.correctCount || 0) - (a.correctCount || 0);
            if ((b.score || 0) !== (a.score || 0)) return (b.score || 0) - (a.score || 0);
            if ((b.maxStreak || 0) !== (a.maxStreak || 0)) return (b.maxStreak || 0) - (a.maxStreak || 0);
            return (a.joinedAt || 0) - (b.joinedAt || 0);
          });
      }

      function getMyLiveRankInfo(studentsMap, sid) {
        const list = getLiveRanking(studentsMap);
        const idx = list.findIndex(s => s.id === sid);
        return {
          rank: idx >= 0 ? idx + 1 : list.length + 1,
          total: list.length,
          me: idx >= 0 ? list[idx] : null
        };
      }

      function getStreakPraise(streak) {
        if (streak >= 7) return { title: `👑 ${streak}연속 정답! 전설의 동류항 마스터!`, sub: '완벽한 정확도예요! 이 기세로 끝까지 가자!' };
        if (streak >= 5) return { title: `🌟 ${streak}연속 정답! 정말 대단해요!`, sub: '동류항 감각이 완전히 자리 잡았어요!' };
        if (streak >= 3) return { title: `🔥 ${streak}연속 정답! 아주 잘하고 있어요!`, sub: '집중력이 최고예요! 다음 문제도 자신 있게!' };
        return null;
      }

      function hideAllScreens() {
        el.homeScreen.classList.add('hidden');
        el.lobbyScreen.classList.add('hidden');
        el.gameScreen.classList.add('hidden');
        el.liveJoinScreen.classList.add('hidden');
        el.liveTeacherScreen.classList.add('hidden');
        el.liveStudentScreen.classList.add('hidden');
      }

      function stopLiveTeacherLoops() {
        if (liveState.teacherHeartbeat) { clearInterval(liveState.teacherHeartbeat); liveState.teacherHeartbeat = null; }
        if (liveState.teacherTick) { clearInterval(liveState.teacherTick); liveState.teacherTick = null; }
        if (liveState.answersRef && liveState.answersCb) {
          liveState.answersRef.off('value', liveState.answersCb);
        }
        liveState.answersRef = null;
        liveState.answersCb = null;
        liveState.answersRound = 0;
        liveState.answersMap = {};
      }

      function stopLiveRaf() {
        if (liveState.rafId) { cancelAnimationFrame(liveState.rafId); liveState.rafId = null; }
      }

      function startLiveRaf() {
        stopLiveRaf();
        function loop() {
          const room = liveState.room;
          if (room && room.question && (liveState.role === 'teacher' || liveState.role === 'student')) {
            const q = room.question;
            const fill = document.getElementById(liveState.role === 'teacher' ? 'live-t-fill' : 'live-s-fill');
            const num = document.getElementById(liveState.role === 'teacher' ? 'live-t-time' : 'live-s-time');
            if (fill && num) {
              if (room.status === 'question') {
                const left = Math.max(0, q.endsAt - serverNow());
                const ratio = q.limitMs > 0 ? (left / q.limitMs) : 0;
                fill.style.width = `${(ratio * 100).toFixed(1)}%`;
                fill.classList.toggle('warn', ratio <= 0.45 && ratio > 0.22);
                fill.classList.toggle('danger', ratio <= 0.22);
                num.textContent = `${(left / 1000).toFixed(1)}s`;
                const sec = Math.ceil(left / 1000);
                if (sec <= 3 && sec > 0 && sec !== liveState.lastLiveTickSec) {
                  liveState.lastLiveTickSec = sec;
                  sound.sfxTick();
                }
              } else if (room.status === 'all_submitted') {
                const stopped = room.stoppedAt || q.endsAt;
                const left = Math.max(0, q.endsAt - stopped);
                fill.style.width = `${(q.limitMs > 0 ? (left / q.limitMs) * 100 : 0).toFixed(1)}%`;
                num.textContent = '완료!';
              } else if (room.status === 'time_up') {
                fill.style.width = '0%';
                fill.classList.add('danger');
                num.textContent = '0.0s';
              }
            }
          }
          liveState.rafId = requestAnimationFrame(loop);
        }
        liveState.rafId = requestAnimationFrame(loop);
      }

      /* ----- 교사 라이브 방 열기 & 제어 ----- */
      function openTeacherPinModal() {
        sound.ensureCtx();
        const prev = loadLiveSession();
        if (prev && prev.pinVerified) {
          openOrResumeTeacherRoom();
          return;
        }
        el.teacherPinInput.value = '';
        el.teacherPinError.classList.add('hidden');
        el.modalTeacherPin.classList.remove('hidden');
        setTimeout(() => el.teacherPinInput.focus(), 60);
      }

      async function openOrResumeTeacherRoom() {
        if (!rtdb) {
          showToast('⚠️ 실시간 서버에 연결되지 않았습니다.');
          return;
        }
        stopAllLoops();
        const snap = await getLiveRef().once('value');
        const existing = snap.val();
        const now = serverNow();

        let roomData;
        if (existing && isLiveRoomAlive(existing)) {
          // 기존 활성 방을 교사로 인계/복구
          roomData = existing;
          roomData.teacherId = myId;
          roomData.teacherOnline = true;
          roomData.teacherDisconnectedAt = null;
          roomData.teacherHeartbeat = now;
          await getLiveRef().update({
            teacherId: myId,
            teacherOnline: true,
            teacherDisconnectedAt: null,
            teacherHeartbeat: firebase.database.ServerValue.TIMESTAMP
          });
        } else {
          roomData = {
            active: true,
            teacherId: myId,
            teacherOnline: true,
            teacherDisconnectedAt: null,
            teacherHeartbeat: now,
            createdAt: now,
            status: 'lobby',
            config: {
              defaultQType: 'ox',
              diff: 'basic',
              startSec: 10,
              stepSec: 0.5,
              minSec: 4,
              totalRounds: 15
            },
            round: 0,
            question: null,
            stats: null,
            students: null
          };
          await getLiveAnsRef().remove().catch(() => {});
          await getLiveRef().set(roomData);
        }

        liveState.role = 'teacher';
        liveState.room = roomData;
        liveState.lastTeacherRenderKey = '';
        liveState.lastTeacherCtrlKey = '';
        saveLiveSession({ role: 'teacher', teacherId: myId, pinVerified: true });

        try {
          getLiveRef().onDisconnect().update({
            teacherOnline: false,
            teacherDisconnectedAt: firebase.database.ServerValue.TIMESTAMP
          });
        } catch (_) {}

        startTeacherLoops();
        enterLiveTeacherScreen();
      }

      function startTeacherLoops() {
        stopLiveTeacherLoops();
        liveState.teacherHeartbeat = setInterval(() => {
          if (liveState.role !== 'teacher' || !rtdb) return;
          getLiveRef().update({
            teacherOnline: true,
            teacherDisconnectedAt: null,
            teacherHeartbeat: firebase.database.ServerValue.TIMESTAMP
          }).catch(() => {});
        }, 3000);

        liveState.teacherTick = setInterval(async () => {
          if (liveState.role !== 'teacher' || !liveState.room) return;
          const room = liveState.room;
          if (room.status === 'question' && room.question) {
            const now = serverNow();
            if (now >= room.question.endsAt + 250) {
              await getLiveRef().update({ status: 'time_up', stoppedAt: room.question.endsAt }).catch(() => {});
            }
          }
        }, 120);
      }

      function watchTeacherRoundAnswers(roundNum) {
        if (!rtdb || liveState.role !== 'teacher' || !roundNum) return;
        if (liveState.answersRound === roundNum && liveState.answersRef) return;
        if (liveState.answersRef && liveState.answersCb) {
          liveState.answersRef.off('value', liveState.answersCb);
        }
        liveState.answersRound = roundNum;
        liveState.answersMap = {};
        const aRef = getLiveAnsRef(String(roundNum));
        liveState.answersRef = aRef;
        liveState.answersCb = async (snap) => {
          liveState.answersMap = snap.val() || {};
          updateTeacherSubmitCounters();
          const room = liveState.room;
          if (!room || room.status !== 'question' || room.round !== roundNum) return;
          const activeStudents = Object.values(room.students || {}).filter(s => s && s.online !== false);
          const answeredCount = Object.keys(liveState.answersMap).length;
          if (activeStudents.length > 0 && answeredCount >= activeStudents.length) {
            if (liveState.lastAllDoneSoundRound !== roundNum) {
              liveState.lastAllDoneSoundRound = roundNum;
              sound.sfxOk();
            }
            await getLiveRef().update({
              status: 'all_submitted',
              stoppedAt: serverNow()
            }).catch(() => {});
          }
        };
        aRef.on('value', liveState.answersCb);
      }

      function updateTeacherSubmitCounters() {
        const room = liveState.room;
        if (!room || liveState.role !== 'teacher') return;
        const cntEl = document.getElementById('live-t-submit-text');
        const barEl = document.getElementById('live-t-submit-fill');
        const activeStudents = Object.values(room.students || {}).filter(s => s && s.online !== false);
        const total = Math.max(activeStudents.length, Object.keys(liveState.answersMap).length);
        const done = Object.keys(liveState.answersMap).length;
        if (cntEl) cntEl.textContent = `제출 현황: ${done} / ${total}명`;
        if (barEl) barEl.style.width = `${total > 0 ? Math.min(100, (done / total) * 100) : 0}%`;
      }

      function enterLiveTeacherScreen() {
        state.screen = 'live-teacher';
        hideAllScreens();
        el.liveTeacherScreen.classList.remove('hidden');
        renderTeacherLive();
        startLiveRaf();
      }

      async function teacherLaunchQuestion(qTypeOverride = null) {
        if (liveState.role !== 'teacher' || !liveState.room || !rtdb) return;
        sound.ensureCtx();
        sound.sfxFlip();
        const room = liveState.room;
        const cfg = room.config || { defaultQType: 'ox', diff: 'basic', startSec: 10, stepSec: 0.5, minSec: 4, totalRounds: 15 };
        const nextRound = (room.round || 0) + 1;

        let qType = qTypeOverride;
        if (!qType) {
          if (cfg.defaultQType === 'mix') qType = (nextRound % 3 === 0) ? 'sum' : 'ox';
          else qType = cfg.defaultQType || 'ox';
        }

        const baseSec = Math.max(Number(cfg.minSec) || 4, (Number(cfg.startSec) || 10) - (nextRound - 1) * (Number(cfg.stepSec) || 0.5));
        const finalSec = (qType === 'sum') ? (baseSec + 4) : baseSec;
        const limitMs = Math.round(finalSec * 1000);
        const now = serverNow();

        let question;
        if (qType === 'ox') {
          const { pair, isLike } = generateKkutuPair(cfg.diff || 'basic');
          question = {
            round: nextRound,
            qType: 'ox',
            limitMs,
            startTs: now,
            endsAt: now + limitMs,
            pair,
            isLike,
            explain: explainPair(pair[0], pair[1])
          };
        } else {
          const prob = generateSumRound(cfg.diff || 'basic');
          const correctIdx = prob.choices.findIndex(c => c.correct);
          question = {
            round: nextRound,
            qType: 'sum',
            limitMs,
            startTs: now,
            endsAt: now + limitMs,
            cards: prob.cards,
            choices: prob.choices,
            correctIdx,
            explain: prob.explain
          };
        }

        liveState.lastLiveTickSec = -1;
        await getLiveRef().update({
          status: 'question',
          round: nextRound,
          question,
          stoppedAt: null,
          stats: null
        });
        watchTeacherRoundAnswers(nextRound);
      }

      async function teacherRevealAnswer() {
        if (liveState.role !== 'teacher' || !liveState.room || !rtdb) return;
        const room = liveState.room;
        const q = room.question;
        if (!q) return;
        sound.ensureCtx();
        sound.sfxOk();

        const round = room.round;
        const ansSnap = await getLiveAnsRef(String(round)).once('value');
        const answers = ansSnap.val() || {};
        const students = JSON.parse(JSON.stringify(room.students || {}));

        const dist = (q.qType === 'ox') ? [0, 0] : [0, 0, 0, 0];
        let answeredCount = 0;
        let correctCount = 0;
        let totalActive = 0;

        for (const st of Object.values(students)) {
          if (!st || !st.id) continue;
          if (st.online !== false) totalActive++;
          const ans = answers[st.id];
          if (ans && ans.choice !== undefined && ans.choice !== null) {
            answeredCount++;
            if (q.qType === 'ox') {
              if (ans.choice === true) dist[0]++;
              else dist[1]++;
            } else {
              const ci = Number(ans.choice);
              if (ci >= 0 && ci < dist.length) dist[ci]++;
            }
          }

          const isOk = ans && (
            q.qType === 'ox'
              ? (ans.choice === q.isLike)
              : (Number(ans.choice) === q.correctIdx)
          );

          if (isOk) {
            correctCount++;
            const subTs = Number(ans.submittedAt) || q.endsAt;
            const remainMs = Math.max(0, q.endsAt - Math.min(subTs, q.endsAt));
            const speedBonus = Math.round(LIVE_SPEED_BONUS_MAX * Math.min(1, q.limitMs > 0 ? remainMs / q.limitMs : 0));
            const gain = LIVE_BASE_POINTS + speedBonus;
            st.score = (st.score || 0) + gain;
            st.correctCount = (st.correctCount || 0) + 1;
            st.streak = (st.streak || 0) + 1;
            st.maxStreak = Math.max(st.maxStreak || 0, st.streak);
            st.lastRound = round;
            st.lastOk = true;
            st.lastGain = gain;
            st.lastChoice = ans.choice;
          } else {
            st.streak = 0;
            st.lastRound = round;
            st.lastOk = false;
            st.lastGain = 0;
            st.lastChoice = ans ? ans.choice : null;
          }
        }

        const stats = { totalActive: Math.max(totalActive, answeredCount), answeredCount, correctCount, dist };
        await getLiveRef().update({
          status: 'reveal',
          students,
          stats
        });
      }

      async function teacherShowLeaderboard(isFinal = false) {
        if (liveState.role !== 'teacher' || !rtdb) return;
        sound.ensureCtx();
        if (isFinal) {
          sound.sfxWin();
          launchConfetti();
        }
        await getLiveRef().update({ status: isFinal ? 'finished' : 'leaderboard' });
      }

      async function teacherResetToLobby() {
        if (liveState.role !== 'teacher' || !liveState.room || !rtdb) return;
        const students = JSON.parse(JSON.stringify(liveState.room.students || {}));
        for (const st of Object.values(students)) {
          st.score = 0;
          st.correctCount = 0;
          st.streak = 0;
          st.maxStreak = 0;
          st.lastRound = 0;
          st.lastOk = false;
          st.lastGain = 0;
          st.lastChoice = null;
        }
        await getLiveAnsRef().remove().catch(() => {});
        await getLiveRef().update({
          status: 'lobby',
          round: 0,
          question: null,
          stats: null,
          stoppedAt: null,
          students
        });
      }

      async function teacherCloseLiveRoom() {
        stopLiveTeacherLoops();
        stopLiveRaf();
        liveState.role = null;
        saveLiveSession(null);
        if (rtdb) {
          try {
            await getLiveRef().onDisconnect().cancel().catch(() => {});
            await getLiveRef().remove();
            await getLiveAnsRef().remove().catch(() => {});
          } catch (_) {}
        }
        liveState.room = null;
        hideAllScreens();
        el.homeScreen.classList.remove('hidden');
        state.screen = 'home';
        showToast('라이브 교실 방을 닫았습니다.');
      }

      function renderTeacherLive() {
        const room = liveState.room;
        if (!room || liveState.role !== 'teacher') return;

        const students = Object.values(room.students || {}).filter(s => s && s.id);
        const onlineCount = students.filter(s => s.online !== false).length;
        const cfg = room.config || { defaultQType: 'ox', diff: 'basic', startSec: 10, stepSec: 0.5, minSec: 4, totalRounds: 15 };
        const totalLabel = cfg.totalRounds > 0 ? ` / ${cfg.totalRounds}` : '';
        el.teacherCountPill.textContent = `👥 ${onlineCount} / ${LIVE_MAX_STUDENTS}명`;

        const statusNames = {
          lobby: '대기실',
          question: `문제 ${room.round}${totalLabel} 진행 중`,
          all_submitted: `문제 ${room.round}${totalLabel} · 전원 제출 완료!`,
          time_up: `문제 ${room.round}${totalLabel} · 시간 종료`,
          reveal: `문제 ${room.round}${totalLabel} · 정답 공개`,
          leaderboard: `중간 랭킹 (${room.round}문제 완료)`,
          finished: `최종 시상 (${room.round}문제 완료)`
        };
        el.teacherHudPill.textContent = `🎓 교사 라이브 · ${statusNames[room.status] || room.status}`;

        if (room.status === 'question' || room.status === 'all_submitted' || room.status === 'time_up') {
          watchTeacherRoundAnswers(room.round);
        }

        const renderKey = `${room.status}_${room.round}_${onlineCount}_${students.length}_${JSON.stringify(cfg)}_${room.stats ? room.stats.correctCount : 0}`;
        if (renderKey === liveState.lastTeacherRenderKey) {
          updateTeacherSubmitCounters();
          return;
        }
        liveState.lastTeacherRenderKey = renderKey;

        if (room.status === 'lobby') {
          el.teacherShell.innerHTML = `
            <div class="t-box" style="background:linear-gradient(135deg, rgba(16,185,129,0.2), rgba(14,165,233,0.2)); border-color:#34d399; text-align:center;">
              <div style="font-size:1.15rem; font-weight:900; color:#fde047;">📢 학생들이 흥류갈리에 접속하면 자동으로 이 교실로 입장합니다!</div>
              <div style="font-size:0.84rem; color:#e2e8f0; margin-top:4px;">방 코드 입력 불필요 · 아이디 입력 후 즉시 대기실 입장 · 최대 90명 동시 참여</div>
            </div>
            <div class="teacher-grid-2">
              <div class="t-box">
                <div style="font-size:0.94rem; font-weight:900; color:#6ee7b7; margin-bottom:10px;">⚙️ 수업 설정</div>
                <div class="t-config-row">
                  <span>기본 문제 유형</span>
                  <select class="t-select" id="tc-qtype">
                    <option value="ox" ${cfg.defaultQType === 'ox' ? 'selected' : ''}>⭕❌ O/X 퀴즈 (기본)</option>
                    <option value="mix" ${cfg.defaultQType === 'mix' ? 'selected' : ''}>🎲 혼합 (O/X + 동류항 합)</option>
                    <option value="sum" ${cfg.defaultQType === 'sum' ? 'selected' : ''}>➕ 동류항 합 4지선다</option>
                  </select>
                </div>
                <div class="t-config-row">
                  <span>난이도</span>
                  <select class="t-select" id="tc-diff">
                    <option value="basic" ${cfg.diff === 'basic' ? 'selected' : ''}>📗 기본 (중1 교과서)</option>
                    <option value="adv" ${cfg.diff === 'adv' ? 'selected' : ''}>📕 심화 (분수·xy·함정)</option>
                  </select>
                </div>
                <div class="t-config-row">
                  <span>시작 제한 시간</span>
                  <select class="t-select" id="tc-startsec">
                    ${[8, 10, 12, 15, 20].map(v => `<option value="${v}" ${Number(cfg.startSec) === v ? 'selected' : ''}>${v}초</option>`).join('')}
                  </select>
                </div>
                <div class="t-config-row">
                  <span>문제당 시간 단축</span>
                  <select class="t-select" id="tc-stepsec">
                    ${[0, 0.5, 1].map(v => `<option value="${v}" ${Number(cfg.stepSec) === v ? 'selected' : ''}>${v === 0 ? '고정 (단축 안 함)' : `−${v}초씩 빨라짐`}</option>`).join('')}
                  </select>
                </div>
                <div class="t-config-row">
                  <span>최소 제한 시간</span>
                  <select class="t-select" id="tc-minsec">
                    ${[3, 4, 5, 6].map(v => `<option value="${v}" ${Number(cfg.minSec) === v ? 'selected' : ''}>최소 ${v}초</option>`).join('')}
                  </select>
                </div>
                <div class="t-config-row" style="margin-bottom:0;">
                  <span>목표 문제 수</span>
                  <select class="t-select" id="tc-rounds">
                    ${[10, 15, 20, 0].map(v => `<option value="${v}" ${Number(cfg.totalRounds) === v ? 'selected' : ''}>${v === 0 ? '무제한 (자유 종료)' : `${v}문제`}</option>`).join('')}
                  </select>
                </div>
              </div>

              <div class="t-box">
                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
                  <span style="font-size:0.94rem; font-weight:900; color:#7dd3fc;">🙋 입장한 학생 명단 (${onlineCount}명)</span>
                  <span style="font-size:0.74rem; color:#94a3b8;">정답 +1,000점 / 속도 최대 +50점</span>
                </div>
                <div class="student-chip-wall">
                  ${students.length === 0
                    ? '<div style="width:100%; text-align:center; color:#94a3b8; padding:26px 0; font-weight:800;">학생들의 입장을 기다리고 있습니다...</div>'
                    : students.map(s => `<span class="st-chip ${s.online === false ? 'off' : ''}">${escapeHtml(s.name)}</span>`).join('')}
                </div>
              </div>
            </div>
          `;

          const bindCfg = (id, key, isNum) => {
            const node = document.getElementById(id);
            if (!node) return;
            node.addEventListener('change', () => {
              const val = isNum ? Number(node.value) : node.value;
              getLiveRef(`config/${key}`).set(val).catch(() => {});
            });
          };
          bindCfg('tc-qtype', 'defaultQType', false);
          bindCfg('tc-diff', 'diff', false);
          bindCfg('tc-startsec', 'startSec', true);
          bindCfg('tc-stepsec', 'stepSec', true);
          bindCfg('tc-minsec', 'minSec', true);
          bindCfg('tc-rounds', 'totalRounds', true);

          el.teacherControls.innerHTML = `
            <button type="button" class="btn btn-emerald" id="tc-btn-start" style="min-width:240px;">🚀 수업 시작! (첫 문제 출제)</button>
          `;
          document.getElementById('tc-btn-start').addEventListener('click', () => teacherLaunchQuestion());

        } else if (room.status === 'question' || room.status === 'all_submitted' || room.status === 'time_up') {
          const q = room.question;
          const isAllDone = room.status === 'all_submitted';
          const isTimeUp = room.status === 'time_up';

          const qHtml = (q.qType === 'ox')
            ? `
              <div style="font-size:1rem; font-weight:900; color:#fde047;">두 항은 동류항일까요? (⭕ / ❌)</div>
              <div class="kkutu-pair" style="max-width:760px;">
                <div class="term-card kkutu-card"><div class="term-math">${q.pair[0].html}</div></div>
                <div style="text-align:center; font-size:1.4rem; font-weight:900; color:#94a3b8;">VS</div>
                <div class="term-card kkutu-card"><div class="term-math">${q.pair[1].html}</div></div>
              </div>
            `
            : `
              <div style="font-size:1rem; font-weight:900; color:#c4b5fd;">4장의 항을 모두 더해서 간단히 정리하면?</div>
              <div class="sum-cards-row" style="max-width:780px;">
                ${q.cards.map(c => `<div class="sum-mini-card" style="min-height:110px; font-size:clamp(1.7rem, 3.8vw, 2.5rem);">${c.html}</div>`).join('')}
              </div>
              <div class="sum-choices-grid" style="width:100%; max-width:760px; margin-top:4px;">
                ${q.choices.map((ch, i) => `<div class="sum-choice-btn" style="cursor:default; min-height:66px; font-size:clamp(1.35rem, 3vw, 1.9rem);"><span style="color:#94a3b8; font-size:0.85rem; margin-right:8px;">${i + 1})</span>${ch.html}</div>`).join('')}
              </div>
            `;

          el.teacherShell.innerHTML = `
            <div class="t-submit-bar-wrap">
              <div style="flex:1; min-width:200px;">
                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:5px;">
                  <span style="font-size:0.96rem; font-weight:900; color:#e0f2fe;" id="live-t-submit-text">제출 현황: 0 / ${onlineCount}명</span>
                  <span style="font-size:0.82rem; font-weight:800; color:#94a3b8;">제한 시간 ${(q.limitMs / 1000).toFixed(1)}초</span>
                </div>
                <div class="kkutu-track" style="height:12px;"><div class="kkutu-fill" id="live-t-submit-fill" style="width:0%; background:linear-gradient(90deg, #38bdf8, #34d399);"></div></div>
              </div>
              ${isAllDone ? '<div class="t-all-done-pill">✅ 전원 제출 완료!</div>' : ''}
              ${isTimeUp ? '<div class="t-all-done-pill" style="background:linear-gradient(90deg,#f59e0b,#dc2626);">⏰ 제한 시간 종료!</div>' : ''}
            </div>

            <div class="kkutu-timer-wrap">
              <div class="kkutu-track" style="height:18px;"><div class="kkutu-fill" id="live-t-fill"></div></div>
              <span class="kkutu-time-num" id="live-t-time" style="font-size:1.3rem; min-width:64px;">${(q.limitMs / 1000).toFixed(1)}s</span>
            </div>

            <div class="t-question-big">${qHtml}</div>
          `;
          updateTeacherSubmitCounters();

          el.teacherControls.innerHTML = `
            <button type="button" class="btn ${isAllDone || isTimeUp ? 'btn-emerald' : 'btn-amber'}" id="tc-btn-reveal" style="min-width:220px;">
              ${isAllDone || isTimeUp ? '🔍 정답 확인하기!' : '⏹️ 마감 후 정답 확인'}
            </button>
          `;
          document.getElementById('tc-btn-reveal').addEventListener('click', teacherRevealAnswer);

        } else if (room.status === 'reveal') {
          const q = room.question;
          const st = room.stats || { totalActive: 0, answeredCount: 0, correctCount: 0, dist: [] };
          const pct = st.answeredCount > 0 ? Math.round((st.correctCount / st.answeredCount) * 100) : 0;

          const distHtml = (q.qType === 'ox')
            ? [
                { label: '⭕ 동류항이다', cnt: st.dist[0] || 0, ok: q.isLike === true },
                { label: '❌ 아니다', cnt: st.dist[1] || 0, ok: q.isLike === false }
              ].map(d => {
                const w = st.answeredCount > 0 ? Math.round((d.cnt / st.answeredCount) * 100) : 0;
                return `
                  <div class="dist-item ${d.ok ? 'is-correct' : ''}">
                    <div style="font-size:1.05rem; font-weight:900;">${d.ok ? '✅ ' : ''}${d.label}</div>
                    <div class="dist-track"><div class="dist-fill" style="width:${w}%;"></div></div>
                    <div style="font-size:0.88rem; font-weight:800; color:#fde047;">${d.cnt}명 (${w}%)</div>
                  </div>
                `;
              }).join('')
            : q.choices.map((ch, i) => {
                const cnt = st.dist[i] || 0;
                const w = st.answeredCount > 0 ? Math.round((cnt / st.answeredCount) * 100) : 0;
                return `
                  <div class="dist-item ${ch.correct ? 'is-correct' : ''}">
                    <div style="font-size:1.2rem; font-weight:900;">${ch.correct ? '✅ ' : ''}${ch.html}</div>
                    <div class="dist-track"><div class="dist-fill" style="width:${w}%;"></div></div>
                    <div style="font-size:0.84rem; font-weight:800; color:#fde047;">${cnt}명 (${w}%)</div>
                  </div>
                `;
              }).join('');

          const answerTitle = (q.qType === 'ox')
            ? (q.isLike ? '⭕ 정답: 동류항입니다!' : '❌ 정답: 동류항이 아닙니다!')
            : `✅ 정답: ${q.choices[q.correctIdx].html}`;

          el.teacherShell.innerHTML = `
            <div class="t-question-big" style="border-color:#10b981;">
              <div style="font-size:1.5rem; font-weight:900; color:#6ee7b7;">${answerTitle}</div>
              <div style="font-size:1.02rem; font-weight:800; color:#f8fafc; word-break:keep-all;">💡 ${q.explain}</div>
              <div style="font-size:0.9rem; font-weight:900; color:#fde047;">정답률 ${pct}% (${st.correctCount} / ${st.answeredCount}명 정답)</div>
              <div class="dist-bars">${distHtml}</div>
            </div>
          `;

          const reachedTarget = (cfg.totalRounds > 0 && room.round >= cfg.totalRounds);
          el.teacherControls.innerHTML = `
            <button type="button" class="btn btn-amber" id="tc-btn-rank">🏆 중간 랭킹 보기</button>
            <button type="button" class="btn btn-emerald" id="tc-btn-next-ox">➡️ 다음 문제 (O/X)</button>
            <button type="button" class="btn btn-violet" id="tc-btn-next-sum">➕ 다음 문제 (동류항 합)</button>
            <button type="button" class="btn ${reachedTarget ? 'btn-rose' : 'btn-secondary'}" id="tc-btn-finish">🏁 최종 시상</button>
          `;
          document.getElementById('tc-btn-rank').addEventListener('click', () => teacherShowLeaderboard(false));
          document.getElementById('tc-btn-next-ox').addEventListener('click', () => teacherLaunchQuestion('ox'));
          document.getElementById('tc-btn-next-sum').addEventListener('click', () => teacherLaunchQuestion('sum'));
          document.getElementById('tc-btn-finish').addEventListener('click', () => teacherShowLeaderboard(true));

        } else if (room.status === 'leaderboard' || room.status === 'finished') {
          const isFinal = room.status === 'finished';
          const ranked = getLiveRanking(room.students);
          const top3 = [ranked[0], ranked[1], ranked[2]];
          const medals = ['🥇 1위', '🥈 2위', '🥉 3위'];
          const pCls = ['p1', 'p2', 'p3'];

          el.teacherShell.innerHTML = `
            <div style="text-align:center; font-size:1.35rem; font-weight:900; color:#fde047;">
              ${isFinal ? '🏆 최종 명예의 전당!' : `📊 중간 랭킹 (총 ${room.round}문제 진행)`}
            </div>
            <div class="podium-row">
              ${top3.map((p, i) => `
                <div class="podium-card ${pCls[i]}">
                  <div style="font-size:1rem; font-weight:900;">${medals[i]}</div>
                  <div style="font-size:1.15rem; font-weight:900; color:#fff; margin:4px 0;">${p ? escapeHtml(p.name) : '-'}</div>
                  <div style="font-size:0.84rem; font-weight:800; color:#6ee7b7;">${p ? `정답 ${p.correctCount || 0}개` : ''}</div>
                  <div style="font-size:0.9rem; font-weight:900; color:#fde047;">${p ? `${(p.score || 0).toLocaleString()}점` : ''}</div>
                </div>
              `).join('')}
            </div>
            <div class="full-rank-scroll">
              <table class="rank-table" style="margin:0;">
                <thead>
                  <tr><th>순위</th><th>학생 아이디</th><th>정답 수</th><th>연속 정답</th><th>총점</th></tr>
                </thead>
                <tbody>
                  ${ranked.length === 0
                    ? '<tr><td colspan="5" style="padding:18px; opacity:0.6;">참여 학생이 없습니다.</td></tr>'
                    : ranked.map((p, i) => `
                        <tr class="${i === 0 ? 'top1' : ''}">
                          <td>${i < 3 ? medals[i] : `${i + 1}위`}</td>
                          <td>${escapeHtml(p.name)}</td>
                          <td style="color:#6ee7b7;">${p.correctCount || 0}개</td>
                          <td style="color:#fb923c;">${(p.streak || 0) >= 3 ? `🔥 ${p.streak}연속` : `최고 ${p.maxStreak || 0}`}</td>
                          <td style="color:#fde047;">${(p.score || 0).toLocaleString()}점</td>
                        </tr>
                      `).join('')}
                </tbody>
              </table>
            </div>
          `;

          if (isFinal) {
            el.teacherControls.innerHTML = `
              <button type="button" class="btn btn-emerald" id="tc-btn-newgame">🔄 점수 초기화 · 새 게임 준비</button>
              <button type="button" class="btn btn-rose" id="tc-btn-close2">🚪 교실 방 닫기</button>
            `;
            document.getElementById('tc-btn-newgame').addEventListener('click', teacherResetToLobby);
            document.getElementById('tc-btn-close2').addEventListener('click', teacherCloseLiveRoom);
          } else {
            el.teacherControls.innerHTML = `
              <button type="button" class="btn btn-emerald" id="tc-btn-next-ox2">➡️ 다음 문제 (O/X)</button>
              <button type="button" class="btn btn-violet" id="tc-btn-next-sum2">➕ 다음 문제 (동류항 합)</button>
              <button type="button" class="btn btn-rose" id="tc-btn-finish2">🏁 최종 시상 · 종료</button>
            `;
            document.getElementById('tc-btn-next-ox2').addEventListener('click', () => teacherLaunchQuestion('ox'));
            document.getElementById('tc-btn-next-sum2').addEventListener('click', () => teacherLaunchQuestion('sum'));
            document.getElementById('tc-btn-finish2').addEventListener('click', () => teacherShowLeaderboard(true));
          }
        }
      }

      /* ----- 학생 라이브 교실 자동 입장 & 참여 ----- */
      function enterLiveJoinScreen() {
        state.screen = 'live-join';
        hideAllScreens();
        el.liveJoinScreen.classList.remove('hidden');
        try {
          const saved = localStorage.getItem('heung_heungryu_nick') || el.nickInput.value.trim();
          if (saved && !el.liveNickInput.value) el.liveNickInput.value = saved;
        } catch {}
        updateLiveJoinMeta();
        setTimeout(() => el.liveNickInput.focus(), 80);
      }

      function updateLiveJoinMeta() {
        const room = liveState.room;
        if (!room) return;
        const cnt = Object.values(room.students || {}).filter(s => s && s.online !== false).length;
        el.liveJoinCount.textContent = `👥 현재 ${cnt}명 참여 중 (최대 ${LIVE_MAX_STUDENTS}명)`;
      }

      async function joinLiveAsStudent(nickOverride = null) {
        sound.ensureCtx();
        if (!rtdb || !liveState.room || !isLiveRoomAlive(liveState.room)) {
          showToast('현재 열려 있는 선생님 교실이 없습니다.');
          return;
        }
        const nick = (nickOverride || el.liveNickInput.value.trim()).slice(0, 10);
        if (!nick) {
          showToast('아이디(이름)를 입력해 주세요!');
          return;
        }
        try { localStorage.setItem('heung_heungryu_nick', nick); } catch {}
        el.nickInput.value = nick;

        const existingMap = liveState.room.students || {};
        const onlineCount = Object.values(existingMap).filter(s => s && s.online !== false).length;
        if (!existingMap[myId] && onlineCount >= LIVE_MAX_STUDENTS) {
          showToast(`최대 인원(${LIVE_MAX_STUDENTS}명)이 가득 찼습니다.`);
          return;
        }

        el.btnLiveJoinSubmit.disabled = true;
        try {
          const stRef = getLiveRef(`students/${myId}`);
          if (existingMap[myId]) {
            await stRef.update({ name: nick, online: true });
          } else {
            await stRef.set({
              id: myId,
              name: nick,
              online: true,
              joinedAt: serverNow(),
              score: 0,
              correctCount: 0,
              streak: 0,
              maxStreak: 0,
              lastRound: 0,
              lastOk: false,
              lastGain: 0,
              lastChoice: null
            });
          }
          try { stRef.child('online').onDisconnect().set(false); } catch (_) {}

          liveState.role = 'student';
          liveState.optOutAuto = false;
          liveState.lastStudentRenderKey = '';
          liveState.lastStudentDockKey = '';
          saveLiveSession({ role: 'student', nick });

          state.screen = 'live-student';
          hideAllScreens();
          el.liveStudentScreen.classList.remove('hidden');
          renderStudentLive();
          startLiveRaf();
        } catch (err) {
          showToast(`⚠️ 입장 실패: ${(err && err.code) || '네트워크 확인'}`);
        } finally {
          el.btnLiveJoinSubmit.disabled = false;
        }
      }

      async function leaveLiveStudent(optOut = true) {
        stopLiveRaf();
        if (liveState.role === 'student' && rtdb) {
          try {
            const stRef = getLiveRef(`students/${myId}`);
            await stRef.child('online').onDisconnect().cancel().catch(() => {});
            await stRef.child('online').set(false).catch(() => {});
          } catch (_) {}
        }
        liveState.role = null;
        liveState.optOutAuto = optOut;
        liveState.mySubmittedRound = 0;
        liveState.mySubmittedChoice = null;
        saveLiveSession(null);
        hideAllScreens();
        el.homeScreen.classList.remove('hidden');
        state.screen = 'home';
      }

      async function studentSubmitLiveAnswer(choice) {
        const room = liveState.room;
        if (!room || liveState.role !== 'student' || room.status !== 'question' || !room.question) return;
        const r = room.round;
        if (liveState.mySubmittedRound === r) return;
        sound.ensureCtx();
        sound.sfxFlip();

        liveState.mySubmittedRound = r;
        liveState.mySubmittedChoice = choice;
        // 즉시 버튼 잠금 & 제출 표시 (0초 체감!)
        liveState.lastStudentDockKey = '';
        renderStudentLive();

        try {
          await getLiveAnsRef(`${r}/${myId}`).set({
            choice,
            submittedAt: firebase.database.ServerValue.TIMESTAMP
          });
        } catch (_) {
          liveState.mySubmittedRound = 0;
          liveState.mySubmittedChoice = null;
          liveState.lastStudentDockKey = '';
          showToast('⚠️ 제출 재시도해 주세요!');
          renderStudentLive();
        }
      }

      function renderStudentLive() {
        const room = liveState.room;
        if (!room || liveState.role !== 'student') return;

        const info = getMyLiveRankInfo(room.students, myId);
        const me = info.me;
        const myName = me ? me.name : (el.liveNickInput.value.trim() || '학생');
        el.stHudName.textContent = `🎓 ${myName}`;
        el.stHudRank.textContent = (room.round > 0 && me)
          ? `🏅 ${info.rank}위 / ${info.total}명 · ${(me.score || 0).toLocaleString()}점`
          : `👥 ${info.total}명 대기 중`;

        // 라운드가 바뀌면 이전 제출 상태 초기화
        if (room.status === 'question' && liveState.mySubmittedRound !== room.round) {
          liveState.mySubmittedChoice = null;
        }
        const submitted = (liveState.mySubmittedRound === room.round);

        const stageKey = `${room.status}_${room.round}_${submitted}_${me ? `${me.score}_${me.streak}_${me.lastRound}_${me.lastOk}` : '0'}_${info.rank}_${info.total}`;
        const dockKey = `${room.status}_${room.round}_${submitted}_${liveState.mySubmittedChoice}`;

        if (stageKey !== liveState.lastStudentRenderKey) {
          liveState.lastStudentRenderKey = stageKey;

          if (room.status === 'lobby') {
            el.liveStudentStage.innerHTML = `
              <div class="student-result-card" style="border-color:#34d399;">
                <div style="font-size:2.4rem; margin-bottom:6px;">🙌</div>
                <div style="font-size:1.22rem; font-weight:900; color:#6ee7b7;">교실 입장 완료!</div>
                <div style="font-size:0.88rem; color:#cbd5e1; margin-top:6px; line-height:1.5; word-break:keep-all;">
                  선생님이 <strong>수업 시작</strong>을 누르면 바로 문제가 시작됩니다.<br />
                  정확하게 맞출수록 점수가 크게 올라가고, <strong>3연속 정답</strong>부터 특별 칭찬이 뜹니다!
                </div>
                <div style="margin-top:12px; font-size:0.85rem; font-weight:900; color:#fde047;">👥 현재 ${info.total}명 함께 대기 중</div>
              </div>
            `;
          } else if (room.status === 'question' || room.status === 'all_submitted' || room.status === 'time_up') {
            const q = room.question;
            const statusMsg = submitted
              ? '✅ 제출 완료! 선생님이 정답을 공개할 때까지 잠시만 기다려 주세요.'
              : (room.status === 'question'
                  ? (q.qType === 'ox' ? '두 항이 동류항인지 아래 O / X를 눌러주세요!' : '4장의 합을 정리한 식을 아래에서 고르세요!')
                  : '⏳ 마감되었습니다! 곧 선생님이 정답을 공개합니다.');

            const qHtml = (q.qType === 'ox')
              ? `
                <div class="kkutu-pair">
                  <div class="term-card kkutu-card"><div class="term-math">${q.pair[0].html}</div></div>
                  <div style="text-align:center; font-size:1.1rem; font-weight:900; color:#94a3b8;">VS</div>
                  <div class="term-card kkutu-card"><div class="term-math">${q.pair[1].html}</div></div>
                </div>
              `
              : `
                <div class="sum-cards-row">
                  ${q.cards.map(c => `<div class="sum-mini-card">${c.html}</div>`).join('')}
                </div>
              `;

            el.liveStudentStage.innerHTML = `
              <div class="status-banner ${submitted ? 'ok' : (room.status !== 'question' ? 'warn' : '')}">${statusMsg}</div>
              <div class="kkutu-timer-wrap">
                <div class="kkutu-track"><div class="kkutu-fill" id="live-s-fill"></div></div>
                <span class="kkutu-time-num" id="live-s-time">${(q.limitMs / 1000).toFixed(1)}s</span>
              </div>
              <div style="width:100%; text-align:center; font-size:0.78rem; font-weight:800; color:#93c5fd;">문제 ${room.round} · 제한 ${(q.limitMs / 1000).toFixed(1)}초</div>
              ${qHtml}
            `;
          } else if (room.status === 'reveal') {
            const q = room.question;
            const myOk = !!(me && me.lastRound === room.round && me.lastOk);
            const myGain = (me && me.lastRound === room.round) ? (me.lastGain || 0) : 0;
            const myStreak = me ? (me.streak || 0) : 0;
            const praise = myOk ? getStreakPraise(myStreak) : null;

            if (liveState.lastRevealSoundRound !== room.round) {
              liveState.lastRevealSoundRound = room.round;
              if (myOk) {
                sound.sfxOk();
                if (myStreak >= 3) launchConfetti();
              } else {
                sound.sfxNg();
              }
            }

            const ansLabel = (q.qType === 'ox')
              ? (q.isLike ? '⭕ 동류항이다' : '❌ 동류항이 아니다')
              : q.choices[q.correctIdx].html;

            el.liveStudentStage.innerHTML = `
              ${praise ? `
                <div class="streak-praise-card">
                  <div class="streak-praise-title">${praise.title}</div>
                  <div class="streak-praise-sub">${praise.sub}</div>
                </div>
              ` : ''}
              <div class="student-result-card ${myOk ? 'is-ok' : 'is-ng'}">
                <div style="font-size:1.5rem; font-weight:900; color:${myOk ? '#6ee7b7' : '#fca5a5'};">
                  ${myOk ? `⭕ 정답! (+${myGain.toLocaleString()}점)` : '❌ 아쉽지만 다음 문제 도전!'}
                </div>
                <div style="margin-top:8px; font-size:0.96rem; font-weight:800; color:#ffffff;">정답: ${ansLabel}</div>
                <div style="margin-top:5px; font-size:0.82rem; color:#cbd5e1; line-height:1.45; word-break:keep-all;">💡 ${q.explain}</div>
                <div class="my-rank-grid">
                  <div class="my-rank-stat"><div class="k">내 현재 순위</div><div class="v">${info.rank}위 <span style="font-size:0.74rem; color:#94a3b8;">/ ${info.total}</span></div></div>
                  <div class="my-rank-stat"><div class="k">맞춘 개수</div><div class="v" style="color:#6ee7b7;">${me ? (me.correctCount || 0) : 0} / ${room.round}</div></div>
                  <div class="my-rank-stat"><div class="k">내 총점</div><div class="v">${me ? (me.score || 0).toLocaleString() : 0}</div></div>
                </div>
              </div>
              <div style="font-size:0.8rem; color:#93c5fd; font-weight:800;">⏳ 선생님이 다음 문제를 시작하면 바로 화면이 바뀝니다.</div>
            `;
          } else if (room.status === 'leaderboard' || room.status === 'finished') {
            const isFinal = room.status === 'finished';
            const myStreak = me ? (me.streak || 0) : 0;
            const myMaxStreak = me ? (me.maxStreak || 0) : 0;
            const praise = getStreakPraise(Math.max(myStreak, isFinal ? myMaxStreak : 0));
            if (isFinal && info.rank <= 3) launchConfetti();

            el.liveStudentStage.innerHTML = `
              ${praise ? `
                <div class="streak-praise-card">
                  <div class="streak-praise-title">${praise.title}</div>
                  <div class="streak-praise-sub">${praise.sub}</div>
                </div>
              ` : ''}
              <div class="student-result-card" style="border-color:#facc15;">
                <div style="font-size:1.1rem; font-weight:900; color:#fde047;">${isFinal ? '🏆 최종 내 성적표!' : '📊 현재 내 순위 확인!'}</div>
                <div style="font-size:2.7rem; font-weight:900; color:#ffffff; margin:6px 0 2px;">${info.rank}위 <span style="font-size:1.1rem; color:#94a3b8;">/ ${info.total}명</span></div>
                <div style="font-size:1.1rem; font-weight:900; color:#6ee7b7;">${me ? (me.score || 0).toLocaleString() : 0}점</div>
                <div class="my-rank-grid">
                  <div class="my-rank-stat"><div class="k">맞춘 개수</div><div class="v" style="color:#6ee7b7;">${me ? (me.correctCount || 0) : 0} / ${room.round}</div></div>
                  <div class="my-rank-stat"><div class="k">현재 연속</div><div class="v" style="color:#fb923c;">${myStreak}연속</div></div>
                  <div class="my-rank-stat"><div class="k">최고 연속</div><div class="v" style="color:#38bdf8;">${myMaxStreak}연속</div></div>
                </div>
              </div>
              <div style="font-size:0.82rem; color:#cbd5e1; font-weight:800;">
                ${isFinal ? '🎉 끝까지 도전하느라 수고 많았어요!' : '📺 앞 화면에서 전체 랭킹을 확인해 보세요!'}
              </div>
            `;
          }
        }

        // 하단 학생 입력 도크 (키 바뀔 때만 갱신 — 터치 씹힘 0%!)
        if (dockKey !== liveState.lastStudentDockKey) {
          liveState.lastStudentDockKey = dockKey;
          if (room.status === 'question' && room.question) {
            const q = room.question;
            if (q.qType === 'ox') {
              el.liveStudentDock.innerHTML = `
                <div class="ox-grid">
                  <button type="button" class="ox-btn yes" id="btn-live-ox-yes" ${submitted ? 'disabled' : ''} style="${submitted && liveState.mySubmittedChoice === true ? 'opacity:1; box-shadow:0 0 0 3px #fde047;' : ''}">
                    <span>⭕ 동류항이다!</span>
                    <span class="ox-sub">${submitted && liveState.mySubmittedChoice === true ? '내가 선택한 답' : '문자·차수 같음'}</span>
                  </button>
                  <button type="button" class="ox-btn no" id="btn-live-ox-no" ${submitted ? 'disabled' : ''} style="${submitted && liveState.mySubmittedChoice === false ? 'opacity:1; box-shadow:0 0 0 3px #fde047;' : ''}">
                    <span>❌ 아니다!</span>
                    <span class="ox-sub">${submitted && liveState.mySubmittedChoice === false ? '내가 선택한 답' : '문자·차수 다름'}</span>
                  </button>
                </div>
              `;
              bindInstantTap(document.getElementById('btn-live-ox-yes'), () => studentSubmitLiveAnswer(true));
              bindInstantTap(document.getElementById('btn-live-ox-no'), () => studentSubmitLiveAnswer(false));
            } else {
              el.liveStudentDock.innerHTML = `
                <div class="sum-choices-grid">
                  ${q.choices.map((ch, idx) => `
                    <button type="button" class="sum-choice-btn" data-live-cidx="${idx}" ${submitted ? 'disabled' : ''} style="${submitted && liveState.mySubmittedChoice === idx ? 'opacity:1; border-color:#fde047; background:rgba(250,204,21,0.22);' : ''}">
                      ${ch.html}
                    </button>
                  `).join('')}
                </div>
              `;
              el.liveStudentDock.querySelectorAll('[data-live-cidx]').forEach(btn => {
                bindInstantTap(btn, () => studentSubmitLiveAnswer(Number(btn.dataset.liveCidx)));
              });
            }
          } else {
            el.liveStudentDock.innerHTML = `
              <div style="text-align:center; padding:12px 6px; font-size:0.86rem; font-weight:800; color:#94a3b8;">
                ${room.status === 'lobby' ? '⏳ 선생님이 수업을 시작하면 버튼이 열립니다.' : '📺 선생님 화면의 진행을 따라와 주세요!'}
              </div>
            `;
          }
        }
      }

      /* ----- 라이브 교실 글로벌 실시간 감시 (열리면 학생 자동 직행!) ----- */
      function initLiveClassroomWatcher() {
        if (!rtdb) return;
        getLiveRef().on('value', (snap) => {
          const room = snap.val();
          const alive = isLiveRoomAlive(room);
          if (room && room.active && !alive) {
            // 교사가 30초 이상 끊긴 유령 라이브 방 자동 정리
            getLiveRef().remove().catch(() => {});
            liveState.room = null;
          } else {
            liveState.room = alive ? room : null;
          }

          el.btnJoinLiveBanner.classList.toggle('hidden', !alive);

          if (!alive) {
            if (liveState.role === 'student' || state.screen === 'live-join') {
              showToast('선생님이 라이브 교실을 종료했습니다.');
              leaveLiveStudent(false);
            }
            liveState.optOutAuto = false;
            return;
          }

          // 교사로 접속 중이면 교사 화면 갱신
          if (liveState.role === 'teacher') {
            renderTeacherLive();
            return;
          }

          // 학생으로 접속 중이면 학생 화면 갱신
          if (liveState.role === 'student') {
            renderStudentLive();
            return;
          }

          // 아직 입장 전: 이전 세션 자동 복구 확인
          const prev = loadLiveSession();
          if (prev && prev.role === 'teacher' && room.teacherId === myId) {
            openOrResumeTeacherRoom();
            return;
          }
          if (prev && prev.role === 'student' && prev.nick && !liveState.optOutAuto && state.screen === 'home') {
            joinLiveAsStudent(prev.nick);
            return;
          }

          // 홈 화면에 있는 학생은 방 코드 없이 자동으로 큰 방 아이디 입력 화면으로 직행!
          if (state.screen === 'home' && !liveState.optOutAuto) {
            enterLiveJoinScreen();
          } else if (state.screen === 'live-join') {
            updateLiveJoinMeta();
          }
        });
      }

      /* ----- 라이브 교실 이벤트 바인딩 ----- */
      el.btnOpenTeacherLive.addEventListener('click', openTeacherPinModal);
      el.btnLiveJoinTeacher.addEventListener('click', openTeacherPinModal);
      el.btnJoinLiveBanner.addEventListener('click', () => {
        liveState.optOutAuto = false;
        enterLiveJoinScreen();
      });
      el.btnLiveJoinBack.addEventListener('click', () => {
        liveState.optOutAuto = true;
        hideAllScreens();
        el.homeScreen.classList.remove('hidden');
        state.screen = 'home';
      });
      el.liveJoinForm.addEventListener('submit', (e) => {
        e.preventDefault();
        joinLiveAsStudent();
      });
      el.btnStExit.addEventListener('click', () => leaveLiveStudent(true));
      el.btnTeacherMute.addEventListener('click', () => sound.setMute(!sound.muted));
      el.btnStMute.addEventListener('click', () => sound.setMute(!sound.muted));
      el.btnTeacherCloseRoom.addEventListener('click', teacherCloseLiveRoom);

      el.teacherPinForm.addEventListener('submit', (e) => {
        e.preventDefault();
        if (el.teacherPinInput.value.trim() === TEACHER_PIN) {
          el.modalTeacherPin.classList.add('hidden');
          openOrResumeTeacherRoom();
        } else {
          el.teacherPinError.classList.remove('hidden');
          el.teacherPinInput.value = '';
          el.teacherPinInput.focus();
        }
      });
      el.btnTeacherPinCancel.addEventListener('click', () => el.modalTeacherPin.classList.add('hidden'));

      // 크롬북/PC 학생용 라이브 교실 단축키
      window.addEventListener('keydown', (e) => {
        if (e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
        const tag = document.activeElement && document.activeElement.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA') return;
        if (liveState.role !== 'student' || !liveState.room || liveState.room.status !== 'question') return;
        const q = liveState.room.question;
        if (!q) return;
        if (q.qType === 'ox') {
          if (e.code === 'KeyO' || e.code === 'ArrowLeft') { e.preventDefault(); studentSubmitLiveAnswer(true); }
          else if (e.code === 'KeyX' || e.code === 'ArrowRight') { e.preventDefault(); studentSubmitLiveAnswer(false); }
        } else {
          const map = { Digit1: 0, Digit2: 1, Digit3: 2, Digit4: 3, Numpad1: 0, Numpad2: 1, Numpad3: 2, Numpad4: 3 };
          if (map[e.code] !== undefined) { e.preventDefault(); studentSubmitLiveAnswer(map[e.code]); }
        }
      });

      // 교사 탭 닫기 시 30초 유예 자동 정리용 keepalive 기록
      window.addEventListener('pagehide', () => {
        if (liveState.role === 'teacher') {
          try {
            fetch(`${DB_BASE}/${LIVE_ROOT}.json`, {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ teacherOnline: false, teacherDisconnectedAt: serverNow() }),
              keepalive: true
            });
          } catch (_) {}
        }
      });

      // URL ?teacher=1 지원 + 라이브 감시 시작
      initLiveClassroomWatcher();
      try {
        if (new URLSearchParams(location.search).get('teacher') === '1') {
          setTimeout(openTeacherPinModal, 150);
        }
      } catch {}

  window.HeungryuLive = {
    handlePopstate() {
      if (!el.modalTeacherPin.classList.contains('hidden')) { el.modalTeacherPin.classList.add('hidden'); return true; }
      if (liveState.role === 'student') { leaveLiveStudent(true); return true; }
      if (liveState.role === 'teacher') { return true; }
      if (state.screen === 'live-join') {
        liveState.optOutAuto = true;
        hideAllScreens();
        el.homeScreen.classList.remove('hidden');
        state.screen = 'home';
        return true;
      }
      return false;
    }
  };
})();
