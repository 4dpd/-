// ============================================================
//  game.js — 게임 전체 상태 관리 (구글 앱스크립트 연동 포함)
//  역할: 성 HP, 타이머, 승패 조건, 맵 생성, 점수 저장, 랭킹 표시
// ============================================================

class GameManager {
  constructor(scene, camera, renderer) {
    this.scene    = scene;
    this.camera   = camera;
    this.renderer = renderer;

    // ── 게임 설정 ──
    this.GAME_DURATION = 120;   // 2분
    this.MAX_CASTLE_HP = 100;

    // ── 게임 상태 ──
    this.castleHp   = this.MAX_CASTLE_HP;
    this.timeLeft   = this.GAME_DURATION;
    this.killCount  = 0;
    this.isGameOver = false;
    this.isWin      = false;
    this.finalScore = 0;        // 최종 점수

    // ── UI 요소 ──
    this.elCastleHpValue  = document.getElementById('castle-hp-value');
    this.elCastleHpBar    = document.getElementById('castle-hp-bar');
    this.elTimerDisplay   = document.getElementById('timer-display');
    this.elKillCount      = document.getElementById('kill-count');
    this.elOverlay        = document.getElementById('overlay');
    this.elOverlayTitle   = document.getElementById('overlay-title');
    this.elOverlaySub     = document.getElementById('overlay-sub');
    this.elOverlayScore   = document.getElementById('overlay-score');
    this.elOverlayRank    = document.getElementById('overlay-rank');
    this.elRankingList    = document.getElementById('ranking-list');
    this.elWaveBanner     = document.getElementById('wave-banner');
    this.elApiStatus      = document.getElementById('api-status');

    // ── 맵 오브젝트 목록 (재시작 시 제거) ──
    this.mapObjects = [];

    // ── 서브 시스템 초기화 ──
    this._buildMap();
    this._buildCastle();
    this._buildLights();

    this.player  = new Player(scene);
    this.spawner = new EnemySpawner(
      scene,
      (dmg) => this._onEnemyReachedCastle(dmg),
      ()    => this._onEnemyKilled(),
      3.0
    );
    this.towerMgr = new TowerManager(scene, camera, renderer);

    // API 연결 상태 표시
    this._checkApiStatus();

    this._showWaveBanner('⚔ 좀비가 몰려온다!');
    console.log('[GameManager] 게임 시작!');
  }

  // ────────────────────────────────────────
  //  API 연결 상태 확인 및 UI 표시
  // ────────────────────────────────────────
  async _checkApiStatus() {
    if (!window.api) return;

    if (window.api.isConfigured) {
      this.elApiStatus.textContent = '● 서버 확인 중...';
      const ok = await window.api.ping();
      if (ok) {
        this.elApiStatus.textContent = '● 구글 시트 연결됨';
        this.elApiStatus.className   = 'connected';
        console.log('[GameManager] 구글 앱스크립트 연결 성공!');
      } else {
        this.elApiStatus.textContent = '● 서버 오류 (로컬 모드)';
        this.elApiStatus.className   = 'local';
      }
    } else {
      this.elApiStatus.textContent = '● 로컬 저장 모드';
      this.elApiStatus.className   = 'local';
    }
  }

  // ────────────────────────────────────────
  //  맵 생성
  // ────────────────────────────────────────
  _buildMap() {
    // 잔디 바닥
    const grassGeo = new THREE.PlaneGeometry(60, 60);
    const grassMat = new THREE.MeshLambertMaterial({ color: 0x3a6e2a });
    const grass    = new THREE.Mesh(grassGeo, grassMat);
    grass.rotation.x = -Math.PI / 2;
    grass.receiveShadow = true;
    this.scene.add(grass);
    this.mapObjects.push(grass);

    // 경로(길)
    const pathSegments = [
      { x: -16, z:  0,  w: 14, d: 3 },
      { x: -10, z:  5,  w:  3, d: 10 },
      { x:   0, z: 10,  w: 23, d: 3 },
      { x:  10, z:  0,  w:  3, d: 23 },
      { x:  16, z: -10, w: 14, d: 3 },
    ];

    const pathMat = new THREE.MeshLambertMaterial({ color: 0xb8a070 });
    for (const seg of pathSegments) {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(seg.w, seg.d), pathMat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(seg.x, 0.02, seg.z);
      mesh.receiveShadow = true;
      this.scene.add(mesh);
      this.mapObjects.push(mesh);
    }

    this._plantTrees();
    console.log('[GameManager] 맵 생성 완료');
  }

  _plantTrees() {
    const positions = [
      [-18,-8],[-15,-12],[-5,-15],[5,-15],[18,5],
      [-18,8],[-8,15],[8,15],[20,5],[-20,-5],[0,-18],[0,18],
    ];
    for (const [x, z] of positions) {
      const trunk = new THREE.Mesh(
        new THREE.CylinderGeometry(0.2, 0.3, 1.5, 6),
        new THREE.MeshLambertMaterial({ color: 0x6b4226 })
      );
      trunk.position.set(x, 0.75, z);
      trunk.castShadow = true;
      this.scene.add(trunk);
      this.mapObjects.push(trunk);

      const leaves = new THREE.Mesh(
        new THREE.ConeGeometry(1.0, 2.0, 7),
        new THREE.MeshLambertMaterial({ color: 0x2d7a2d })
      );
      leaves.position.set(x, 2.5, z);
      leaves.castShadow = true;
      this.scene.add(leaves);
      this.mapObjects.push(leaves);
    }
  }

  // ────────────────────────────────────────
  //  성 생성
  // ────────────────────────────────────────
  _buildCastle() {
    const group = new THREE.Group();

    const body = new THREE.Mesh(
      new THREE.BoxGeometry(4, 5, 4),
      new THREE.MeshLambertMaterial({ color: 0xccbbaa })
    );
    body.position.y = 2.5;
    body.castShadow = true;
    group.add(body);

    for (const [tx, tz] of [[-2,-2],[2,-2],[-2,2],[2,2]]) {
      const t = new THREE.Mesh(
        new THREE.CylinderGeometry(0.55, 0.55, 6, 8),
        new THREE.MeshLambertMaterial({ color: 0xbbaaaa })
      );
      t.position.set(tx, 3, tz);
      t.castShadow = true;
      group.add(t);
    }

    group.position.set(22, 0, -10);
    this.scene.add(group);
    this.castleMesh = group;
    this.mapObjects.push(group);
  }

  // ────────────────────────────────────────
  //  조명
  // ────────────────────────────────────────
  _buildLights() {
    this.scene.add(new THREE.AmbientLight(0xffffff, 0.45));

    const sun = new THREE.DirectionalLight(0xfff5e0, 1.1);
    sun.position.set(15, 30, 10);
    sun.castShadow = true;
    sun.shadow.mapSize.width = sun.shadow.mapSize.height = 2048;
    sun.shadow.camera.left = sun.shadow.camera.bottom = -35;
    sun.shadow.camera.right = sun.shadow.camera.top = 35;
    sun.shadow.camera.far = 80;
    this.scene.add(sun);
  }

  // ────────────────────────────────────────
  //  콜백: 성 피격
  // ────────────────────────────────────────
  _onEnemyReachedCastle(damage) {
    if (this.isGameOver) return;
    this.castleHp = Math.max(0, this.castleHp - damage);
    console.log(`[GameManager] 성 피격 -${damage} → 남은: ${this.castleHp}`);
    this._shakeCastle();
    this._updateHpUI();
    if (this.castleHp <= 0) this._endGame(false);
  }

  // 콜백: 적 처치
  _onEnemyKilled() {
    this.killCount++;
    this.elKillCount.textContent = this.killCount;
  }

  _shakeCastle() {
    const orig = this.castleMesh.position.x;
    let count  = 0;
    const iv   = setInterval(() => {
      this.castleMesh.position.x = orig + (count % 2 === 0 ? 0.3 : -0.3);
      if (++count > 6) { this.castleMesh.position.x = orig; clearInterval(iv); }
    }, 60);
  }

  _updateHpUI() {
    this.elCastleHpValue.textContent = this.castleHp;
    const ratio = this.castleHp / this.MAX_CASTLE_HP;
    this.elCastleHpBar.style.width = (ratio * 100) + '%';
    if (ratio <= 0.3) {
      this.elCastleHpBar.style.background = 'linear-gradient(90deg,#ff1111,#ff4400)';
    } else if (ratio <= 0.6) {
      this.elCastleHpBar.style.background = 'linear-gradient(90deg,#ff8800,#ffcc00)';
    }
  }

  _showWaveBanner(text) {
    this.elWaveBanner.textContent = text;
    this.elWaveBanner.classList.add('show');
    setTimeout(() => this.elWaveBanner.classList.remove('show'), 2500);
  }

  // ────────────────────────────────────────
  //  게임 종료 + 점수 저장 + 랭킹 표시
  // ────────────────────────────────────────
  async _endGame(isWin) {
    if (this.isGameOver) return;
    this.isGameOver = true;
    this.isWin      = isWin;
    this.spawner.active = false;

    // 점수 계산
    const survivedTime = this.GAME_DURATION - Math.max(0, this.timeLeft);
    this.finalScore = GameAPI.calcScore(this.killCount, this.timeLeft, isWin);

    // 오버레이 제목/부제 설정
    if (isWin) {
      this.elOverlayTitle.textContent = '🏆 승리!';
      this.elOverlayTitle.className   = 'win';
      this.elOverlaySub.textContent   = `${this.killCount}마리 처치 · 2분 생존 성공!`;
    } else {
      this.elOverlayTitle.textContent = '💀 패배';
      this.elOverlayTitle.className   = 'lose';
      this.elOverlaySub.textContent   = `성이 함락되었습니다 · 처치: ${this.killCount}`;
    }

    this.elOverlayScore.textContent = `${this.finalScore.toLocaleString()} 점`;
    this.elOverlay.classList.add('visible');

    // ── 점수 저장 → 랭킹 불러오기 ──
    const nickname = window.playerNickname || '익명의 용사';
    await this.loadAndShowRanking(nickname, {
      score:  this.finalScore,
      kills:  this.killCount,
      result: isWin ? '승리' : '패배',
      time:   Math.floor(survivedTime),
    });
  }

  // ────────────────────────────────────────
  //  점수 저장 + 랭킹 로드 + UI 렌더
  // ────────────────────────────────────────
  async loadAndShowRanking(nickname, scoreData) {
    // 랭킹 로딩 표시
    this.elRankingList.innerHTML = '<div id="ranking-loading">랭킹 불러오는 중...</div>';
    this.elOverlayRank.textContent = '전체 순위: 집계 중...';

    let myRank = null;

    try {
      // 점수 저장 (scoreData 가 있을 때만)
      if (scoreData && window.api) {
        const saveResult = await window.api.saveScore(
          nickname,
          scoreData.score,
          scoreData.kills,
          scoreData.result,
          scoreData.time
        );
        myRank = saveResult?.rank ?? null;
        console.log('[GameManager] 저장 결과 순위:', myRank);
      }

      // 랭킹 조회
      const ranking = window.api ? await window.api.getRanking(10) : [];

      // 순위 표시
      if (myRank !== null) {
        this.elOverlayRank.textContent = `전체 순위: ${myRank}위`;
      }

      // 랭킹 테이블 렌더링
      this._renderRankingTable(ranking, nickname, scoreData?.score ?? null);

    } catch (err) {
      console.error('[GameManager] 랭킹 처리 실패:', err);
      this.elRankingList.innerHTML = '<div id="ranking-loading">랭킹을 불러올 수 없습니다</div>';
    }
  }

  // ────────────────────────────────────────
  //  랭킹 테이블 HTML 렌더링
  // ────────────────────────────────────────
  _renderRankingTable(ranking, myNickname, myScore) {
    if (!ranking || ranking.length === 0) {
      this.elRankingList.innerHTML = '<div id="ranking-loading">아직 기록이 없습니다</div>';
      return;
    }

    const rows = ranking.map((entry, idx) => {
      // 내 점수와 닉네임이 일치하면 강조
      const isMe = entry.nickname === myNickname && entry.score === myScore;
      const topClass   = idx < 3 ? 'top' : '';
      const meClass    = isMe ? 'me' : '';
      const resultCls  = entry.result === '승리' ? 'win' : 'lose';
      const medal      = idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `${idx + 1}`;

      return `
        <div class="rank-row ${meClass}">
          <span class="rank-num ${topClass}">${medal}</span>
          <span class="rank-name">${isMe ? '▶ ' : ''}${entry.nickname}</span>
          <span class="rank-score">${Number(entry.score).toLocaleString()}</span>
          <span class="rank-badge ${resultCls}">${entry.result}</span>
        </div>
      `;
    });

    this.elRankingList.innerHTML = rows.join('');
  }

  // ────────────────────────────────────────
  //  매 프레임 업데이트
  // ────────────────────────────────────────
  update(delta) {
    if (this.isGameOver) return;

    // 타이머
    this.timeLeft -= delta;
    const t    = Math.max(0, this.timeLeft);
    const mins = Math.floor(t / 60);
    const secs = Math.floor(t % 60);
    this.elTimerDisplay.textContent = `${mins}:${secs.toString().padStart(2, '0')}`;

    if (t <= 30) this.elTimerDisplay.classList.add('danger');

    if (this.timeLeft <= 0) { this._endGame(true); return; }

    // 서브 시스템
    this.player.update(delta);
    this.spawner.update(delta, this.camera);
    this.towerMgr.update(delta, this.spawner.getAliveEnemies());
  }

  // ────────────────────────────────────────
  //  재시작
  // ────────────────────────────────────────
  restart() {
    this.player.destroy();
    this.spawner.clearAll();
    this.towerMgr.clearAll();

    for (const obj of this.mapObjects) this.scene.remove(obj);
    this.mapObjects = [];

    this.elOverlay.classList.remove('visible');
    this.elTimerDisplay.classList.remove('danger');
    this.elCastleHpBar.style.width = '100%';
    this.elCastleHpBar.style.background = '';

    this.castleHp   = this.MAX_CASTLE_HP;
    this.timeLeft   = this.GAME_DURATION;
    this.killCount  = 0;
    this.isGameOver = false;
    this.isWin      = false;
    this.finalScore = 0;

    this._updateHpUI();
    this.elKillCount.textContent = '0';

    this._buildMap();
    this._buildCastle();
    this._buildLights();

    this.player  = new Player(this.scene);
    this.spawner = new EnemySpawner(
      this.scene,
      (dmg) => this._onEnemyReachedCastle(dmg),
      ()    => this._onEnemyKilled(),
      3.0
    );
    this.spawner.active = true;
    this.towerMgr.towers = [];
    this.towerMgr.active = true;

    this._showWaveBanner('⚔ 다시 시작!');
    console.log('[GameManager] 재시작 완료');
  }
}

// 전역 재시작 함수
window.gameRestart = function () {
  if (window._gameManager) window._gameManager.restart();
};
