import {
	type AchievementIconKey,
	createGameIconSvg,
} from "./achievement-icons";

export type AchievementId =
	| "first_visit"
	| "night_owl"
	| "portfolio_scout"
	| "arch_inspector"
	| "deep_reader"
	| "void_walker"
	| "konami_master"
	| "dash_ace";

export interface AchievementDef {
	id: AchievementId;
	title: string;
	description: string;
	hidden: boolean;
}

interface ToastItem {
	eyebrow: string;
	title: string;
	description: string;
	iconKey: AchievementIconKey;
	highlight?: boolean;
}

const STORAGE_KEY = "vio1etz7_blog_achievements_v1";

export const ACHIEVEMENTS: AchievementDef[] = [
	{
		id: "first_visit",
		title: "冒险启程",
		description: "首次踏入 Vio1etz7 的博客世界",
		hidden: false,
	},
	{
		id: "night_owl",
		title: "昼夜行者",
		description: "切换一次明暗主题模式",
		hidden: false,
	},
	{
		id: "portfolio_scout",
		title: "检阅武器库",
		description: "探访「作品集」页面",
		hidden: false,
	},
	{
		id: "arch_inspector",
		title: "架构显微镜",
		description: "放大检视一张 Mermaid 架构图",
		hidden: false,
	},
	{
		id: "deep_reader",
		title: "潜心研读",
		description: "完整阅读一篇博客文章到底部",
		hidden: false,
	},
	{
		id: "void_walker",
		title: "误入异空间",
		description: "发现 404 失落页面",
		hidden: true,
	},
	{
		id: "konami_master",
		title: "上上下下左右左右",
		description: "输入经典 Konami 秘籍唤醒彩蛋",
		hidden: true,
	},
	{
		id: "dash_ace",
		title: "残影破障",
		description: "在「冲刺小恐龙」中冲刺穿障或单局达到 300 分",
		hidden: true,
	},
];

type UnlockedMap = Partial<Record<AchievementId, number>>;

const toastQueue: ToastItem[] = [];
let isShowingToast = false;
let modalOverlay: HTMLDivElement | null = null;
let resetConfirmTimer = 0;

function readUnlockedMap(): UnlockedMap {
	try {
		const raw = window.localStorage.getItem(STORAGE_KEY);
		if (!raw) return {};
		const parsed: unknown = JSON.parse(raw);
		if (!parsed || typeof parsed !== "object") return {};
		return parsed as UnlockedMap;
	} catch {
		return {};
	}
}

function writeUnlockedMap(map: UnlockedMap): void {
	try {
		window.localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
	} catch {
		// localStorage 不可用时静默忽略
	}
}

export function getUnlockedMap(): UnlockedMap {
	return readUnlockedMap();
}

export function getProgress(): { unlocked: number; total: number } {
	const map = readUnlockedMap();
	let unlocked = 0;
	for (const def of ACHIEVEMENTS) {
		if (map[def.id]) {
			unlocked++;
		}
	}
	return { unlocked, total: ACHIEVEMENTS.length };
}

export function syncAchievementBadges(): void {
	const { unlocked, total } = getProgress();
	const isComplete = total > 0 && unlocked === total;
	document.querySelectorAll("[data-achievement-count]").forEach((el) => {
		el.textContent = `${unlocked}/${total}`;
		el.classList.toggle("text-[var(--primary)]", isComplete);
	});
}

function formatUnlockDate(ts: number): string {
	const d = new Date(ts);
	const y = d.getFullYear();
	const m = String(d.getMonth() + 1).padStart(2, "0");
	const day = String(d.getDate()).padStart(2, "0");
	return `${y}-${m}-${day}`;
}

function ensureToastStack(): HTMLDivElement {
	let stack = document.getElementById(
		"achievement-toast-stack",
	) as HTMLDivElement | null;
	if (stack) return stack;

	stack = document.createElement("div");
	stack.id = "achievement-toast-stack";
	stack.className =
		"fixed bottom-5 right-5 z-[110] flex flex-col gap-2 pointer-events-none max-w-[calc(100vw-2.5rem)]";
	document.body.appendChild(stack);
	return stack;
}

function showNextToast(): void {
	if (isShowingToast || toastQueue.length === 0) return;
	const item = toastQueue.shift();
	if (!item) return;

	isShowingToast = true;
	const stack = ensureToastStack();
	const toast = document.createElement("div");
	toast.setAttribute("role", "status");
	toast.setAttribute("aria-live", "polite");
	toast.className = item.highlight
		? "pointer-events-auto flex items-center gap-3 w-[20.5rem] max-w-full rounded-xl px-4 py-3 " +
			"bg-[var(--card-bg)] border border-[var(--primary)]/50 border-l-4 border-l-[var(--primary)] shadow-xl " +
			"backdrop-blur-md transition-all duration-300 opacity-0 translate-y-3"
		: "pointer-events-auto flex items-center gap-3 w-[19.5rem] max-w-full rounded-xl px-4 py-3 " +
			"bg-[var(--card-bg)] border border-black/10 dark:border-white/15 border-l-4 border-l-[var(--primary)] shadow-xl " +
			"backdrop-blur-md transition-all duration-300 opacity-0 translate-y-3";

	const iconWrap = document.createElement("div");
	iconWrap.className =
		"w-9 h-9 shrink-0 rounded-lg bg-[var(--primary)]/15 text-[var(--primary)] flex items-center justify-center";
	iconWrap.appendChild(createGameIconSvg(item.iconKey, "w-5 h-5"));

	const textWrap = document.createElement("div");
	textWrap.className = "min-w-0 flex-1 flex flex-col gap-0.5";

	const eyebrow = document.createElement("div");
	eyebrow.className =
		"text-[0.68rem] font-bold tracking-wider text-[var(--primary)]";
	eyebrow.textContent = item.eyebrow;

	const title = document.createElement("div");
	title.className = "text-sm font-bold text-90 truncate";
	title.textContent = item.title;

	const desc = document.createElement("div");
	desc.className = "text-xs text-50 leading-relaxed";
	desc.textContent = item.description;

	textWrap.appendChild(eyebrow);
	textWrap.appendChild(title);
	textWrap.appendChild(desc);

	toast.appendChild(iconWrap);
	toast.appendChild(textWrap);
	stack.appendChild(toast);

	window.requestAnimationFrame(() => {
		toast.classList.remove("opacity-0", "translate-y-3");
		toast.classList.add("opacity-100", "translate-y-0");
	});

	window.setTimeout(
		() => {
			toast.classList.remove("opacity-100", "translate-y-0");
			toast.classList.add("opacity-0", "translate-y-2");
			window.setTimeout(() => {
				toast.remove();
				isShowingToast = false;
				showNextToast();
			}, 320);
		},
		item.highlight ? 5000 : 3800,
	);
}

export function unlockAchievement(id: AchievementId): boolean {
	const def = ACHIEVEMENTS.find((item) => item.id === id);
	if (!def) return false;

	const map = readUnlockedMap();
	if (map[id]) return false;

	map[id] = Date.now();
	writeUnlockedMap(map);
	syncAchievementBadges();

	if (modalOverlay && !modalOverlay.classList.contains("hidden")) {
		renderAchievementsModalContent();
	}

	toastQueue.push({
		eyebrow: def.hidden ? "隐藏成就解锁" : "成就解锁",
		title: def.title,
		description: def.description,
		iconKey: def.id,
	});

	const { unlocked, total } = getProgress();
	if (total > 0 && unlocked === total) {
		toastQueue.push({
			eyebrow: "全成就达成",
			title: "全探索通关",
			description: `已解锁本博客的全部 ${total} 项成就，感谢探索`,
			iconKey: "all_complete",
			highlight: true,
		});
	}

	showNextToast();
	return true;
}

function renderAchievementsModalContent(): void {
	if (!modalOverlay) return;
	const body = modalOverlay.querySelector<HTMLElement>(
		"[data-achievements-body]",
	);
	const summary = modalOverlay.querySelector<HTMLElement>(
		"[data-achievements-summary]",
	);
	const bar = modalOverlay.querySelector<HTMLElement>(
		"[data-achievements-bar]",
	);
	const completeBanner = modalOverlay.querySelector<HTMLElement>(
		"[data-achievements-complete]",
	);
	if (!body || !summary || !bar || !completeBanner) return;

	const map = readUnlockedMap();
	const { unlocked, total } = getProgress();
	const pct = total > 0 ? Math.round((unlocked / total) * 100) : 0;
	const isComplete = total > 0 && unlocked === total;

	summary.textContent = `已解锁 ${unlocked} / ${total}（${pct}%）`;
	bar.style.width = `${pct}%`;

	completeBanner.classList.toggle("hidden", !isComplete);

	body.innerHTML = "";
	for (const def of ACHIEVEMENTS) {
		const ts = map[def.id];
		const isUnlocked = Boolean(ts);
		const isSecretLocked = def.hidden && !isUnlocked;

		const card = document.createElement("div");
		card.className = isUnlocked
			? "flex items-start gap-3.5 p-3.5 rounded-xl border border-[var(--primary)]/35 bg-[var(--btn-regular-bg)]/50 transition"
			: "flex items-start gap-3.5 p-3.5 rounded-xl border border-black/10 dark:border-white/10 bg-black/[0.02] dark:bg-white/[0.03] opacity-70 transition";

		const iconBadge = document.createElement("div");
		iconBadge.className = isUnlocked
			? "w-11 h-11 shrink-0 rounded-xl flex items-center justify-center bg-[var(--primary)]/15 text-[var(--primary)] border border-[var(--primary)]/25"
			: "w-11 h-11 shrink-0 rounded-xl flex items-center justify-center bg-black/[0.04] dark:bg-white/[0.06] text-black/35 dark:text-white/35";
		iconBadge.appendChild(
			createGameIconSvg(
				isSecretLocked ? "locked_secret" : def.id,
				isSecretLocked ? "w-5 h-5" : "w-6 h-6",
			),
		);

		const info = document.createElement("div");
		info.className = "min-w-0 flex-1 flex flex-col gap-1";

		const titleRow = document.createElement("div");
		titleRow.className = "flex items-center justify-between gap-2";

		const titleLeft = document.createElement("div");
		titleLeft.className = "flex items-center gap-2 min-w-0 flex-wrap";

		const titleEl = document.createElement("span");
		titleEl.className = "text-sm font-bold text-90";
		titleEl.textContent = isSecretLocked ? "???" : def.title;
		titleLeft.appendChild(titleEl);

		if (def.hidden) {
			const tag = document.createElement("span");
			tag.className = isUnlocked
				? "text-[0.65rem] font-semibold px-1.5 py-0.5 rounded bg-[var(--primary)]/15 text-[var(--primary)]"
				: "text-[0.65rem] font-semibold px-1.5 py-0.5 rounded bg-black/10 dark:bg-white/10 text-50";
			tag.textContent = "隐藏";
			titleLeft.appendChild(tag);
		}

		titleRow.appendChild(titleLeft);

		if (isUnlocked) {
			const stateEl = document.createElement("span");
			stateEl.className =
				"text-[0.65rem] font-semibold text-[var(--primary)] shrink-0";
			stateEl.textContent = "已解锁";
			titleRow.appendChild(stateEl);
		}

		const descEl = document.createElement("p");
		descEl.className = "text-xs text-75 leading-relaxed";
		descEl.textContent = isSecretLocked
			? "隐藏成就 · 探索博客以解锁"
			: def.description;

		info.appendChild(titleRow);
		info.appendChild(descEl);

		if (isUnlocked && ts) {
			const dateEl = document.createElement("div");
			dateEl.className = "text-[0.68rem] text-50 font-mono mt-0.5";
			dateEl.textContent = `解锁于 ${formatUnlockDate(ts)}`;
			info.appendChild(dateEl);
		}

		card.appendChild(iconBadge);
		card.appendChild(info);
		body.appendChild(card);
	}
}

function ensureAchievementsModal(): HTMLDivElement {
	if (modalOverlay) return modalOverlay;

	const overlay = document.createElement("div");
	overlay.id = "achievements-modal";
	overlay.className =
		"hidden fixed inset-0 z-[105] items-center justify-center p-4 bg-black/60 backdrop-blur-sm";
	overlay.setAttribute("role", "dialog");
	overlay.setAttribute("aria-modal", "true");
	overlay.setAttribute("aria-label", "博客成就墙");

	const panel = document.createElement("div");
	panel.className =
		"w-full max-w-2xl max-h-[85vh] flex flex-col rounded-2xl bg-[var(--card-bg)] border border-black/10 dark:border-white/15 shadow-2xl overflow-hidden";

	const header = document.createElement("div");
	header.className =
		"flex items-center justify-between gap-3 px-6 py-4 border-b border-dashed border-[var(--line-divider)]";

	const titleWrap = document.createElement("div");
	const h2 = document.createElement("h2");
	h2.className = "text-lg font-bold text-90";
	h2.textContent = "博客成就墙";
	const summary = document.createElement("p");
	summary.setAttribute("data-achievements-summary", "true");
	summary.className = "text-xs text-50 mt-0.5";
	titleWrap.appendChild(h2);
	titleWrap.appendChild(summary);

	const closeBtn = document.createElement("button");
	closeBtn.type = "button";
	closeBtn.setAttribute("aria-label", "关闭成就墙");
	closeBtn.className =
		"w-8 h-8 rounded-lg btn-regular flex items-center justify-center text-base font-bold cursor-pointer";
	closeBtn.textContent = "×";
	closeBtn.addEventListener("click", () => closeAchievementsModal());

	header.appendChild(titleWrap);
	header.appendChild(closeBtn);

	const barWrap = document.createElement("div");
	barWrap.className = "h-1.5 w-full bg-black/5 dark:bg-white/10";
	const bar = document.createElement("div");
	bar.setAttribute("data-achievements-bar", "true");
	bar.className = "h-full bg-[var(--primary)] transition-all duration-300 w-0";
	barWrap.appendChild(bar);

	const completeBanner = document.createElement("div");
	completeBanner.setAttribute("data-achievements-complete", "true");
	completeBanner.className =
		"hidden mx-5 mt-4 px-4 py-3 rounded-xl border border-[var(--primary)]/40 bg-[var(--btn-regular-bg)]/60 flex items-center gap-3";
	completeBanner.appendChild(
		createGameIconSvg("all_complete", "w-7 h-7 text-[var(--primary)] shrink-0"),
	);
	const completeText = document.createElement("div");
	const completeTitle = document.createElement("div");
	completeTitle.className = "text-sm font-bold text-[var(--primary)]";
	completeTitle.textContent = "全成就达成";
	const completeDesc = document.createElement("p");
	completeDesc.className = "text-xs text-75 mt-0.5 leading-relaxed";
	completeDesc.textContent = `你已解锁本博客的全部 ${ACHIEVEMENTS.length} 项成就，感谢认真探索。`;
	completeText.appendChild(completeTitle);
	completeText.appendChild(completeDesc);
	completeBanner.appendChild(completeText);

	const body = document.createElement("div");
	body.setAttribute("data-achievements-body", "true");
	body.className = "p-5 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-3";

	const footer = document.createElement("div");
	footer.className =
		"flex flex-wrap items-center justify-between gap-2 px-6 py-3 border-t border-dashed border-[var(--line-divider)] text-xs text-50";

	const credit = document.createElement("a");
	credit.href = "https://game-icons.net/";
	credit.target = "_blank";
	credit.rel = "noopener noreferrer";
	credit.className =
		"text-[0.68rem] text-50 hover:text-[var(--primary)] transition";
	credit.textContent = "Icons by Lorc & Skoll · game-icons.net (CC BY 3.0)";

	const resetBtn = document.createElement("button");
	resetBtn.type = "button";
	resetBtn.className =
		"px-2.5 py-1 rounded-md hover:bg-black/5 dark:hover:bg-white/10 text-50 hover:text-[var(--primary)] transition cursor-pointer";
	resetBtn.textContent = "重置进度";

	let awaitingConfirm = false;
	resetBtn.addEventListener("click", () => {
		if (!awaitingConfirm) {
			awaitingConfirm = true;
			resetBtn.textContent = "再次点击确认重置";
			window.clearTimeout(resetConfirmTimer);
			resetConfirmTimer = window.setTimeout(() => {
				awaitingConfirm = false;
				resetBtn.textContent = "重置进度";
			}, 3000);
			return;
		}
		window.clearTimeout(resetConfirmTimer);
		awaitingConfirm = false;
		resetBtn.textContent = "重置进度";
		writeUnlockedMap({});
		syncAchievementBadges();
		renderAchievementsModalContent();
	});

	footer.appendChild(credit);
	footer.appendChild(resetBtn);

	panel.appendChild(header);
	panel.appendChild(barWrap);
	panel.appendChild(completeBanner);
	panel.appendChild(body);
	panel.appendChild(footer);
	overlay.appendChild(panel);
	document.body.appendChild(overlay);

	overlay.addEventListener("click", (e) => {
		if (e.target === overlay) {
			closeAchievementsModal();
		}
	});

	document.addEventListener("keydown", (e) => {
		if (e.key === "Escape" && !overlay.classList.contains("hidden")) {
			closeAchievementsModal();
		}
	});

	modalOverlay = overlay;
	return overlay;
}

export function openAchievementsModal(): void {
	const overlay = ensureAchievementsModal();
	renderAchievementsModalContent();
	overlay.classList.remove("hidden");
	overlay.classList.add("flex");
	document.body.style.overflow = "hidden";
}

export function closeAchievementsModal(): void {
	if (!modalOverlay) return;
	modalOverlay.classList.add("hidden");
	modalOverlay.classList.remove("flex");
	document.body.style.overflow = "";
}
