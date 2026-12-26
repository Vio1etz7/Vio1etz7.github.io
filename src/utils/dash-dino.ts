/**
 * 冲刺小恐龙（Dash Dino）
 *
 * 基于作者早期练手项目 https://github.com/Vio1etz7/Jumping_Dinosaur 重构升级：
 * - 帧率无关的 deltaTime 物理更新（限幅 0.05s，防止切后台回来穿透地面）
 * - 清晰的游戏状态机：READY -> PLAYING -> GAME_OVER（告别 alert / location.reload）
 * - 手感调优：可变跳跃高度、土狼时间（Coyote Time）、跳跃缓冲（Jump Buffer）、空中快落、宽容碰撞箱
 * - 特色技能：呼应 Unity 2D RPG 项目的「冲刺（Dash）」——无敌穿障 + 紫色残影 + 碎裂粒子 + 额外加分
 */

export interface DashDinoCallbacks {
	onDashThrough?: () => void;
	onScoreMilestone?: (score: number) => void;
}

type GameState = "READY" | "PLAYING" | "GAME_OVER";

type ObstacleKind = "cactus" | "pterosaur";

interface CactusVariant {
	width: number;
	height: number;
	arms: number;
}

interface Obstacle {
	kind: ObstacleKind;
	x: number;
	y: number;
	width: number;
	height: number;
	speedOffset: number;
	variant: CactusVariant | null;
	wingTimer: number;
}

interface Afterimage {
	x: number;
	y: number;
	width: number;
	height: number;
	ducking: boolean;
	alpha: number;
}

interface Particle {
	x: number;
	y: number;
	vx: number;
	vy: number;
	size: number;
	life: number;
	maxLife: number;
	color: string;
}

interface FloatingText {
	x: number;
	y: number;
	vy: number;
	text: string;
	life: number;
	maxLife: number;
}

interface Cloud {
	x: number;
	y: number;
	width: number;
	speed: number;
}

interface Palette {
	sky: string;
	ground: string;
	groundDetail: string;
	cloud: string;
	dino: string;
	cactus: string;
	pterosaur: string;
	text: string;
	muted: string;
	accent: string;
}

const HIGH_SCORE_KEY = "dino_highScore";
const SOURCE_REPO_URL = "https://github.com/Vio1etz7/Jumping_Dinosaur";

const CONFIG = {
	width: 640,
	height: 220,
	groundY: 176,
	dinoX: 64,
	dinoStandW: 34,
	dinoStandH: 34,
	dinoDuckW: 38,
	dinoDuckH: 19,
	gravity: 2100,
	fastFallMultiplier: 2.2,
	jumpVelocity: -670,
	jumpCutMultiplier: 0.48,
	coyoteDuration: 0.06,
	jumpBufferDuration: 0.12,
	baseSpeed: 310,
	maxSpeed: 680,
	speedPerScore: 0.85,
	dashDuration: 0.22,
	dashCooldown: 3.0,
	dashBonusSpeed: 280,
	dashBonusScore: 25,
	dashEchoInterval: 0.032,
	hitboxPadding: 4,
	scorePerSecond: 12,
	milestoneScore: 300,
	cactusTypes: [
		{ width: 22, height: 40, arms: 1 }, // 瘦高型
		{ width: 34, height: 24, arms: 2 }, // 矮胖型
		{ width: 30, height: 32, arms: 2 }, // 中等型
		{ width: 46, height: 32, arms: 3 }, // 超宽双株型
	] as CactusVariant[],
	pterosaurYPositions: [108, 132, 150],
	pterosaurW: 38,
	pterosaurH: 24,
};

function isEditableElement(target: EventTarget | null): boolean {
	if (!(target instanceof HTMLElement)) return false;
	const tag = target.tagName;
	return (
		tag === "INPUT" ||
		tag === "TEXTAREA" ||
		tag === "SELECT" ||
		target.isContentEditable
	);
}

function readHighScore(): number {
	try {
		const raw = window.localStorage.getItem(HIGH_SCORE_KEY);
		const num = raw ? Number.parseInt(raw, 10) : 0;
		return Number.isFinite(num) && num > 0 ? num : 0;
	} catch {
		return 0;
	}
}

function saveHighScore(value: number): void {
	try {
		window.localStorage.setItem(HIGH_SCORE_KEY, String(Math.floor(value)));
	} catch {
		// 忽略存储异常
	}
}

function getPalette(): Palette {
	const isDark = document.documentElement.classList.contains("dark");
	const accent =
		getComputedStyle(document.documentElement)
			.getPropertyValue("--primary")
			.trim() || "oklch(0.65 0.16 288)";

	if (isDark) {
		return {
			sky: "#181825",
			ground: "#585b70",
			groundDetail: "#45475a",
			cloud: "rgba(255, 255, 255, 0.1)",
			dino: "#e6e9ef",
			cactus: "#a6adc8",
			pterosaur: "#cdd6f4",
			text: "#e6e9ef",
			muted: "rgba(230, 233, 239, 0.6)",
			accent,
		};
	}
	return {
		sky: "#f7f6fb",
		ground: "#6c6f85",
		groundDetail: "#bcc0cc",
		cloud: "rgba(108, 111, 133, 0.16)",
		dino: "#313244",
		cactus: "#4c4f69",
		pterosaur: "#3b3d52",
		text: "#313244",
		muted: "rgba(49, 50, 68, 0.58)",
		accent,
	};
}

function resolveSpriteUrl(filename: string): string {
	const base = import.meta.env.BASE_URL || "/";
	const normalizedBase = base.endsWith("/") ? base : `${base}/`;
	return `${normalizedBase}images/dino/${filename}`;
}

function loadSprite(filename: string): HTMLImageElement {
	const img = new Image();
	img.src = resolveSpriteUrl(filename);
	return img;
}

export class DashDinoGame {
	private readonly container: HTMLElement;
	private readonly callbacks: DashDinoCallbacks;
	private readonly canvas: HTMLCanvasElement;
	private readonly ctx: CanvasRenderingContext2D;
	private readonly tintCanvas: HTMLCanvasElement;
	private readonly tintCtx: CanvasRenderingContext2D | null;
	private readonly dinoImg: HTMLImageElement;
	private readonly cactusImg: HTMLImageElement;
	private readonly pterosaurImg: HTMLImageElement;
	private readonly jumpBtn: HTMLButtonElement;
	private readonly duckBtn: HTMLButtonElement;
	private readonly dashBtn: HTMLButtonElement;

	private rafId = 0;
	private lastTime = 0;
	private destroyed = false;

	private state: GameState = "READY";
	private score = 0;
	private highScore = readHighScore();
	private milestoneFired = false;
	private runSpeed = CONFIG.baseSpeed;
	private groundOffset = 0;
	private spawnTimer = 1.0;
	private animTimer = 0;
	private shakeTimer = 0;

	// 恐龙实体状态
	private dinoY = CONFIG.groundY - CONFIG.dinoStandH;
	private dinoVy = 0;
	private isGrounded = true;
	private isDucking = false;
	private duckHeld = false;
	private coyoteTimer = 0;
	private jumpBufferTimer = 0;

	// 冲刺技能状态
	private dashTimer = 0;
	private dashCooldownTimer = 0;
	private dashEchoTimer = 0;

	private obstacles: Obstacle[] = [];
	private afterimages: Afterimage[] = [];
	private particles: Particle[] = [];
	private floatingTexts: FloatingText[] = [];
	private clouds: Cloud[] = [];

	private readonly onKeyDownBound: (e: KeyboardEvent) => void;
	private readonly onKeyUpBound: (e: KeyboardEvent) => void;
	private readonly onResizeBound: () => void;

	constructor(container: HTMLElement, callbacks: DashDinoCallbacks = {}) {
		this.container = container;
		this.callbacks = callbacks;

		this.container.innerHTML = "";

		const frame = document.createElement("div");
		frame.className = "w-full select-none";

		const canvasWrap = document.createElement("div");
		canvasWrap.className =
			"relative w-full rounded-xl overflow-hidden border border-black/10 dark:border-white/15";

		this.canvas = document.createElement("canvas");
		this.canvas.className = "block w-full h-auto cursor-pointer touch-none";
		this.canvas.setAttribute("role", "img");
		this.canvas.setAttribute("aria-label", "冲刺小恐龙像素跑酷小游戏");
		canvasWrap.appendChild(this.canvas);

		const ctx = this.canvas.getContext("2d");
		if (!ctx) {
			throw new Error("Canvas 2D context unavailable");
		}
		this.ctx = ctx;

		// 离屏染色画布：用于给透明 PNG 剪影动态上色（亮色/暗黑模式/紫色冲刺残影）
		this.tintCanvas = document.createElement("canvas");
		this.tintCtx = this.tintCanvas.getContext("2d");

		// 加载原仓库 Jumping_Dinosaur 的三张精灵素材
		this.dinoImg = loadSprite("dino.png");
		this.cactusImg = loadSprite("cactus.png");
		this.pterosaurImg = loadSprite("pterosaur.png");

		// 底部操作栏（移动端触控 + 桌面快捷键提示 + 原仓库致谢）
		const bar = document.createElement("div");
		bar.className =
			"mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-50";

		const controls = document.createElement("div");
		controls.className = "flex flex-wrap items-center gap-1.5";

		this.jumpBtn = this.createActionButton("跳跃 Space", () => {
			this.handleJumpPress();
		});
		this.duckBtn = this.createActionButton("下蹲 ↓", () => {});
		this.dashBtn = this.createActionButton("冲刺 Shift", () => {
			this.triggerDash();
		});
		this.dashBtn.classList.add(
			"border-[var(--primary)]/40",
			"text-[var(--primary)]",
		);

		this.bindHoldDuck(this.duckBtn);

		controls.appendChild(this.jumpBtn);
		controls.appendChild(this.duckBtn);
		controls.appendChild(this.dashBtn);

		const credit = document.createElement("a");
		credit.href = SOURCE_REPO_URL;
		credit.target = "_blank";
		credit.rel = "noopener noreferrer";
		credit.className =
			"link text-50 hover:text-[var(--primary)] transition whitespace-nowrap";
		credit.textContent = "基于 Jumping_Dinosaur 重构 ↗";

		bar.appendChild(controls);
		bar.appendChild(credit);

		frame.appendChild(canvasWrap);
		frame.appendChild(bar);
		this.container.appendChild(frame);

		this.seedClouds();
		this.setupCanvasScale();

		this.canvas.addEventListener("pointerdown", (e) => {
			if (e.button !== 0 && e.pointerType === "mouse") return;
			this.handleJumpPress();
		});

		this.onKeyDownBound = (e) => this.handleKeyDown(e);
		this.onKeyUpBound = (e) => this.handleKeyUp(e);
		this.onResizeBound = () => this.setupCanvasScale();

		window.addEventListener("keydown", this.onKeyDownBound);
		window.addEventListener("keyup", this.onKeyUpBound);
		window.addEventListener("resize", this.onResizeBound);

		this.lastTime = performance.now();
		this.loop(this.lastTime);
	}

	private createActionButton(
		label: string,
		onPress: () => void,
	): HTMLButtonElement {
		const btn = document.createElement("button");
		btn.type = "button";
		btn.textContent = label;
		btn.className =
			"px-2.5 py-1 rounded-lg border border-black/10 dark:border-white/15 " +
			"bg-black/[0.03] dark:bg-white/[0.05] text-75 font-medium " +
			"hover:bg-[var(--btn-regular-bg)] active:scale-95 transition cursor-pointer";
		btn.addEventListener("pointerdown", (e) => {
			e.preventDefault();
			onPress();
		});
		return btn;
	}

	private bindHoldDuck(btn: HTMLButtonElement): void {
		const start = (e: PointerEvent) => {
			e.preventDefault();
			this.duckHeld = true;
		};
		const end = () => {
			this.duckHeld = false;
		};
		btn.addEventListener("pointerdown", start);
		btn.addEventListener("pointerup", end);
		btn.addEventListener("pointerleave", end);
		btn.addEventListener("pointercancel", end);
	}

	private setupCanvasScale(): void {
		const dpr = Math.min(window.devicePixelRatio || 1, 2);
		this.canvas.width = CONFIG.width * dpr;
		this.canvas.height = CONFIG.height * dpr;
		this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
	}

	private seedClouds(): void {
		this.clouds = [
			{ x: 110, y: 42, width: 46, speed: 18 },
			{ x: 340, y: 64, width: 58, speed: 13 },
			{ x: 540, y: 36, width: 40, speed: 22 },
		];
	}

	private handleKeyDown(e: KeyboardEvent): void {
		if (this.destroyed || isEditableElement(e.target)) return;

		if (e.code === "Space" || e.code === "ArrowUp" || e.code === "KeyW") {
			e.preventDefault();
			if (!e.repeat) {
				this.handleJumpPress();
			}
			return;
		}

		if (e.code === "ArrowDown" || e.code === "KeyS") {
			e.preventDefault();
			this.duckHeld = true;
			return;
		}

		if (
			(e.code === "ShiftLeft" ||
				e.code === "ShiftRight" ||
				e.code === "KeyK" ||
				e.code === "KeyX") &&
			!e.repeat
		) {
			this.triggerDash();
		}
	}

	private handleKeyUp(e: KeyboardEvent): void {
		if (this.destroyed) return;

		if (e.code === "Space" || e.code === "ArrowUp" || e.code === "KeyW") {
			// 可变跳跃高度：提前松开跳跃键时削减上升速度
			if (this.state === "PLAYING" && this.dinoVy < 0) {
				this.dinoVy *= CONFIG.jumpCutMultiplier;
			}
			return;
		}

		if (e.code === "ArrowDown" || e.code === "KeyS") {
			this.duckHeld = false;
		}
	}

	private handleJumpPress(): void {
		if (this.state === "READY" || this.state === "GAME_OVER") {
			this.startRun();
			return;
		}
		this.jumpBufferTimer = CONFIG.jumpBufferDuration;
	}

	private startRun(): void {
		this.state = "PLAYING";
		this.score = 0;
		this.milestoneFired = false;
		this.runSpeed = CONFIG.baseSpeed;
		this.spawnTimer = 0.9;
		this.shakeTimer = 0;
		this.dinoY = CONFIG.groundY - CONFIG.dinoStandH;
		this.dinoVy = 0;
		this.isGrounded = true;
		this.isDucking = false;
		this.coyoteTimer = 0;
		this.jumpBufferTimer = 0;
		this.dashTimer = 0;
		this.dashCooldownTimer = 0;
		this.dashEchoTimer = 0;
		this.obstacles = [];
		this.afterimages = [];
		this.particles = [];
		this.floatingTexts = [];
	}

	private triggerDash(): void {
		if (this.state === "READY" || this.state === "GAME_OVER") {
			this.startRun();
		}
		if (this.state !== "PLAYING") return;
		if (this.dashTimer > 0 || this.dashCooldownTimer > 0) return;

		this.dashTimer = CONFIG.dashDuration;
		this.dashCooldownTimer = CONFIG.dashCooldown;
		this.dashEchoTimer = 0;
		this.dinoVy = 0;

		const palette = getPalette();
		this.spawnBurst(
			CONFIG.dinoX + 6,
			this.dinoY + this.getDinoHeight() / 2,
			palette.accent,
			10,
			-140,
		);
	}

	private getDinoWidth(): number {
		return this.isDucking ? CONFIG.dinoDuckW : CONFIG.dinoStandW;
	}

	private getDinoHeight(): number {
		return this.isDucking ? CONFIG.dinoDuckH : CONFIG.dinoStandH;
	}

	private spawnObstacle(): void {
		const allowPterosaur = this.score >= 60;
		const isPterosaur = allowPterosaur && Math.random() < 0.28;

		if (isPterosaur) {
			const idx = Math.floor(Math.random() * CONFIG.pterosaurYPositions.length);
			this.obstacles.push({
				kind: "pterosaur",
				x: CONFIG.width + 12,
				y: CONFIG.pterosaurYPositions[idx],
				width: CONFIG.pterosaurW,
				height: CONFIG.pterosaurH,
				speedOffset: 55,
				variant: null,
				wingTimer: 0,
			});
			return;
		}

		const idx = Math.floor(Math.random() * CONFIG.cactusTypes.length);
		const variant = CONFIG.cactusTypes[idx];
		this.obstacles.push({
			kind: "cactus",
			x: CONFIG.width + 12,
			y: CONFIG.groundY - variant.height,
			width: variant.width,
			height: variant.height,
			speedOffset: 0,
			variant,
			wingTimer: 0,
		});
	}

	private spawnBurst(
		cx: number,
		cy: number,
		color: string,
		count: number,
		biasVx = 0,
	): void {
		for (let i = 0; i < count; i++) {
			const angle = Math.random() * Math.PI * 2;
			const speed = 70 + Math.random() * 190;
			const maxLife = 0.25 + Math.random() * 0.25;
			this.particles.push({
				x: cx,
				y: cy,
				vx: Math.cos(angle) * speed + biasVx,
				vy: Math.sin(angle) * speed - 40,
				size: 3 + Math.random() * 3,
				life: maxLife,
				maxLife,
				color,
			});
		}
	}

	private loop(now: number): void {
		if (this.destroyed) return;
		const dt = Math.min(Math.max((now - this.lastTime) / 1000, 0), 0.05);
		this.lastTime = now;

		this.update(dt);
		this.draw();

		this.rafId = window.requestAnimationFrame((t) => this.loop(t));
	}

	private update(dt: number): void {
		this.animTimer += dt;
		if (this.shakeTimer > 0) {
			this.shakeTimer = Math.max(0, this.shakeTimer - dt);
		}

		// 云朵始终缓慢飘动，让待机画面也有生气
		for (const cloud of this.clouds) {
			cloud.x -= cloud.speed * dt * (this.state === "PLAYING" ? 1.5 : 0.6);
			if (cloud.x + cloud.width < 0) {
				cloud.x = CONFIG.width + 20 + Math.random() * 80;
				cloud.y = 28 + Math.random() * 48;
			}
		}

		// 粒子与残影衰减
		for (const p of this.particles) {
			p.x += p.vx * dt;
			p.y += p.vy * dt;
			p.vy += 480 * dt;
			p.life -= dt;
		}
		this.particles = this.particles.filter((p) => p.life > 0);

		for (const echo of this.afterimages) {
			echo.alpha -= dt * 3.8;
		}
		this.afterimages = this.afterimages.filter((e) => e.alpha > 0);

		for (const ft of this.floatingTexts) {
			ft.y += ft.vy * dt;
			ft.life -= dt;
		}
		this.floatingTexts = this.floatingTexts.filter((ft) => ft.life > 0);

		if (this.state !== "PLAYING") return;

		// 随分数平滑提速
		this.runSpeed = Math.min(
			CONFIG.maxSpeed,
			CONFIG.baseSpeed + this.score * CONFIG.speedPerScore,
		);
		const isDashing = this.dashTimer > 0;
		const effectiveSpeed = isDashing
			? this.runSpeed + CONFIG.dashBonusSpeed
			: this.runSpeed;

		this.groundOffset = (this.groundOffset + effectiveSpeed * dt) % 48;

		// 冲刺冷却与残影生成
		if (this.dashCooldownTimer > 0) {
			this.dashCooldownTimer = Math.max(0, this.dashCooldownTimer - dt);
		}
		if (isDashing) {
			this.dashTimer = Math.max(0, this.dashTimer - dt);
			this.dashEchoTimer -= dt;
			if (this.dashEchoTimer <= 0) {
				this.dashEchoTimer = CONFIG.dashEchoInterval;
				this.afterimages.push({
					x: CONFIG.dinoX,
					y: this.dinoY,
					width: this.getDinoWidth(),
					height: this.getDinoHeight(),
					ducking: this.isDucking,
					alpha: 0.65,
				});
			}
		}

		// 下蹲状态同步（落地时压缩碰撞箱）
		const wantDuck = this.duckHeld && this.isGrounded && !isDashing;
		if (wantDuck !== this.isDucking) {
			this.isDucking = wantDuck;
			this.dinoY = CONFIG.groundY - this.getDinoHeight();
		}

		// 土狼时间 & 跳跃缓冲
		if (this.isGrounded) {
			this.coyoteTimer = CONFIG.coyoteDuration;
		} else {
			this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
		}
		if (this.jumpBufferTimer > 0) {
			this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);
		}

		if (this.jumpBufferTimer > 0 && this.coyoteTimer > 0 && !isDashing) {
			this.isDucking = false;
			this.dinoY = CONFIG.groundY - CONFIG.dinoStandH;
			this.dinoVy = CONFIG.jumpVelocity;
			this.isGrounded = false;
			this.coyoteTimer = 0;
			this.jumpBufferTimer = 0;
		}

		// 垂直物理（冲刺期间悬空无重力）
		if (!isDashing) {
			const gravityScale =
				!this.isGrounded && this.duckHeld ? CONFIG.fastFallMultiplier : 1;
			this.dinoVy += CONFIG.gravity * gravityScale * dt;
			this.dinoY += this.dinoVy * dt;

			const floorY = CONFIG.groundY - this.getDinoHeight();
			if (this.dinoY >= floorY) {
				this.dinoY = floorY;
				this.dinoVy = 0;
				this.isGrounded = true;
			}
		}

		// 生成障碍物
		this.spawnTimer -= dt;
		if (this.spawnTimer <= 0) {
			this.spawnObstacle();
			const speedFactor = CONFIG.baseSpeed / this.runSpeed;
			const minGap = Math.max(0.55, 0.9 * speedFactor);
			const maxGap = Math.max(1.05, 1.85 * speedFactor);
			this.spawnTimer = minGap + Math.random() * (maxGap - minGap);
		}

		// 更新障碍物并检测碰撞（内缩碰撞箱提升宽容度）
		const pad = CONFIG.hitboxPadding;
		const dinoLeft = CONFIG.dinoX + pad;
		const dinoRight = CONFIG.dinoX + this.getDinoWidth() - pad;
		const dinoTop = this.dinoY + pad;
		const dinoBottom = this.dinoY + this.getDinoHeight() - pad;
		const palette = getPalette();

		const kept: Obstacle[] = [];
		for (const obs of this.obstacles) {
			obs.x -= (effectiveSpeed + obs.speedOffset) * dt;
			obs.wingTimer += dt;

			const hit =
				dinoLeft < obs.x + obs.width - pad &&
				dinoRight > obs.x + pad &&
				dinoTop < obs.y + obs.height - pad &&
				dinoBottom > obs.y + pad;

			if (hit) {
				if (isDashing) {
					// 冲刺穿障：击碎障碍 + 粒子 + 额外加分 + 微震屏
					this.spawnBurst(
						obs.x + obs.width / 2,
						obs.y + obs.height / 2,
						palette.accent,
						14,
						120,
					);
					this.score += CONFIG.dashBonusScore;
					this.floatingTexts.push({
						x: obs.x + obs.width / 2,
						y: obs.y,
						vy: -65,
						text: `+${CONFIG.dashBonusScore} DASH!`,
						life: 0.75,
						maxLife: 0.75,
					});
					this.shakeTimer = 0.12;
					this.callbacks.onDashThrough?.();
					continue;
				}
				this.triggerGameOver(palette.dino);
				kept.push(obs);
				continue;
			}

			if (obs.x + obs.width > -20) {
				kept.push(obs);
			}
		}
		this.obstacles = kept;

		// 更新分数与最高分
		if (this.state === "PLAYING") {
			this.score += dt * CONFIG.scorePerSecond;
			if (this.score > this.highScore) {
				this.highScore = Math.floor(this.score);
			}
			if (!this.milestoneFired && this.score >= CONFIG.milestoneScore) {
				this.milestoneFired = true;
				this.callbacks.onScoreMilestone?.(Math.floor(this.score));
			}
		}
	}

	private triggerGameOver(color: string): void {
		this.state = "GAME_OVER";
		this.shakeTimer = 0.18;
		this.spawnBurst(
			CONFIG.dinoX + this.getDinoWidth() / 2,
			this.dinoY + this.getDinoHeight() / 2,
			color,
			16,
		);
		if (Math.floor(this.score) >= this.highScore) {
			this.highScore = Math.floor(this.score);
		}
		saveHighScore(this.highScore);
	}

	private draw(): void {
		const ctx = this.ctx;
		const palette = getPalette();

		ctx.save();
		if (this.shakeTimer > 0) {
			const mag = 3 * (this.shakeTimer / 0.18);
			ctx.translate(
				(Math.random() - 0.5) * mag * 2,
				(Math.random() - 0.5) * mag * 2,
			);
		}

		// 背景
		ctx.fillStyle = palette.sky;
		ctx.fillRect(0, 0, CONFIG.width, CONFIG.height);

		// 云朵
		ctx.fillStyle = palette.cloud;
		for (const cloud of this.clouds) {
			ctx.fillRect(cloud.x, cloud.y, cloud.width, 8);
			ctx.fillRect(cloud.x + 8, cloud.y - 6, cloud.width - 16, 6);
		}

		// 地面与滚动碎石纹理
		ctx.fillStyle = palette.ground;
		ctx.fillRect(0, CONFIG.groundY, CONFIG.width, 2);
		ctx.fillStyle = palette.groundDetail;
		for (let x = -this.groundOffset; x < CONFIG.width; x += 48) {
			ctx.fillRect(x, CONFIG.groundY + 7, 10, 2);
			ctx.fillRect(x + 22, CONFIG.groundY + 12, 6, 2);
			ctx.fillRect(x + 36, CONFIG.groundY + 6, 4, 2);
		}

		// 冲刺残影
		for (const echo of this.afterimages) {
			ctx.save();
			ctx.globalAlpha = Math.max(0, echo.alpha);
			this.drawDino(
				echo.x,
				echo.y,
				echo.width,
				echo.height,
				palette.accent,
				false,
			);
			ctx.restore();
		}

		// 障碍物
		for (const obs of this.obstacles) {
			if (obs.kind === "cactus" && obs.variant) {
				this.drawCactus(obs.x, obs.y, obs.variant, palette.cactus);
			} else {
				this.drawPterosaur(
					obs.x,
					obs.y,
					obs.width,
					obs.height,
					obs.wingTimer,
					palette.pterosaur,
				);
			}
		}

		// 主角小恐龙（冲刺时切换为主题紫）
		const dinoColor = this.dashTimer > 0 ? palette.accent : palette.dino;
		const shouldBounce =
			this.isGrounded && this.state === "PLAYING" && !this.isDucking;
		this.drawDino(
			CONFIG.dinoX,
			this.dinoY,
			this.getDinoWidth(),
			this.getDinoHeight(),
			dinoColor,
			shouldBounce,
		);

		// 粒子
		for (const p of this.particles) {
			ctx.save();
			ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
			ctx.fillStyle = p.color;
			ctx.fillRect(p.x, p.y, p.size, p.size);
			ctx.restore();
		}

		// 浮动加分文字
		ctx.font = "bold 12px ui-monospace, SFMono-Regular, monospace";
		ctx.textAlign = "center";
		for (const ft of this.floatingTexts) {
			ctx.save();
			ctx.globalAlpha = Math.max(0, ft.life / ft.maxLife);
			ctx.fillStyle = palette.accent;
			ctx.fillText(ft.text, ft.x, ft.y);
			ctx.restore();
		}

		// 左上角冲刺冷却条
		this.drawDashHud(palette);

		// 右上角分数
		ctx.textAlign = "right";
		ctx.font = "bold 13px ui-monospace, SFMono-Regular, monospace";
		ctx.fillStyle = palette.muted;
		ctx.fillText(
			`HI ${String(Math.floor(this.highScore)).padStart(5, "0")}`,
			CONFIG.width - 92,
			26,
		);
		ctx.fillStyle = palette.text;
		ctx.fillText(
			String(Math.floor(this.score)).padStart(5, "0"),
			CONFIG.width - 18,
			26,
		);

		// 状态提示层
		if (this.state === "READY") {
			ctx.textAlign = "center";
			ctx.font = "bold 15px ui-sans-serif, system-ui, sans-serif";
			ctx.fillStyle = palette.text;
			ctx.fillText(
				"按 空格 / 点击 开始 · Shift 冲刺穿障",
				CONFIG.width / 2,
				96,
			);
			ctx.font = "12px ui-sans-serif, system-ui, sans-serif";
			ctx.fillStyle = palette.muted;
			ctx.fillText("↑/W 跳跃 · ↓/S 下蹲或快落", CONFIG.width / 2, 118);
		} else if (this.state === "GAME_OVER") {
			ctx.textAlign = "center";
			ctx.font = "bold 18px ui-monospace, SFMono-Regular, monospace";
			ctx.fillStyle = palette.text;
			ctx.fillText("GAME OVER", CONFIG.width / 2, 88);
			ctx.font = "13px ui-sans-serif, system-ui, sans-serif";
			ctx.fillStyle = palette.muted;
			ctx.fillText("按 空格 / 点击 再来一局", CONFIG.width / 2, 112);
		}

		ctx.restore();
	}

	private drawDashHud(palette: Palette): void {
		const ctx = this.ctx;
		const x = 18;
		const y = 16;
		const barW = 72;
		const barH = 7;
		const readyRatio =
			this.dashCooldownTimer <= 0
				? 1
				: 1 - this.dashCooldownTimer / CONFIG.dashCooldown;

		ctx.textAlign = "left";
		ctx.font = "bold 11px ui-monospace, SFMono-Regular, monospace";
		ctx.fillStyle = readyRatio >= 1 ? palette.accent : palette.muted;
		ctx.fillText(readyRatio >= 1 ? "DASH READY" : "DASH CD", x, y + 7);

		ctx.fillStyle = palette.cloud;
		ctx.fillRect(x, y + 12, barW, barH);
		ctx.fillStyle = readyRatio >= 1 ? palette.accent : palette.ground;
		ctx.fillRect(x, y + 12, barW * readyRatio, barH);
	}

	private drawTintedSprite(
		img: HTMLImageElement,
		x: number,
		y: number,
		w: number,
		h: number,
		color: string,
	): void {
		if (!img.complete || img.naturalWidth === 0 || !this.tintCtx) {
			this.ctx.fillStyle = color;
			this.ctx.fillRect(x, y, w, h);
			return;
		}

		const tw = img.naturalWidth;
		const th = img.naturalHeight;
		if (this.tintCanvas.width !== tw || this.tintCanvas.height !== th) {
			this.tintCanvas.width = tw;
			this.tintCanvas.height = th;
		}

		this.tintCtx.clearRect(0, 0, tw, th);
		this.tintCtx.globalCompositeOperation = "source-over";
		this.tintCtx.drawImage(img, 0, 0, tw, th);
		this.tintCtx.globalCompositeOperation = "source-in";
		this.tintCtx.fillStyle = color;
		this.tintCtx.fillRect(0, 0, tw, th);
		this.tintCtx.globalCompositeOperation = "source-over";

		this.ctx.drawImage(this.tintCanvas, x, y, w, h);
	}

	private drawDino(
		x: number,
		y: number,
		width: number,
		height: number,
		color: string,
		bounce: boolean,
	): void {
		const offsetY = bounce ? -Math.abs(Math.sin(this.animTimer * 16)) * 2 : 0;
		this.drawTintedSprite(this.dinoImg, x, y + offsetY, width, height, color);
	}

	private drawCactus(
		x: number,
		y: number,
		variant: CactusVariant,
		color: string,
	): void {
		if (variant.arms === 3) {
			// 双株连体仙人掌：并排画两棵，避免单图横向拉伸失真
			const halfW = variant.width / 2 + 2;
			this.drawTintedSprite(
				this.cactusImg,
				x,
				y + 2,
				halfW,
				variant.height - 2,
				color,
			);
			this.drawTintedSprite(
				this.cactusImg,
				x + variant.width - halfW,
				y,
				halfW,
				variant.height,
				color,
			);
			return;
		}

		this.drawTintedSprite(
			this.cactusImg,
			x,
			y,
			variant.width,
			variant.height,
			color,
		);
	}

	private drawPterosaur(
		x: number,
		y: number,
		width: number,
		height: number,
		wingTimer: number,
		color: string,
	): void {
		const bobY = Math.sin(wingTimer * 8) * 2.5;
		this.drawTintedSprite(this.pterosaurImg, x, y + bobY, width, height, color);
	}

	public destroy(): void {
		this.destroyed = true;
		window.cancelAnimationFrame(this.rafId);
		window.removeEventListener("keydown", this.onKeyDownBound);
		window.removeEventListener("keyup", this.onKeyUpBound);
		window.removeEventListener("resize", this.onResizeBound);
	}
}
