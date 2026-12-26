export interface ProjectWebGLConfig {
	/** itch.io 或其他独立部署的 WebGL 试玩嵌入地址（留空时显示“试玩筹备中”） */
	embedUrl: string;
	/** 试玩窗口宽高比，例如 "16 / 9" */
	aspectRatio?: string;
	/** 操作说明 */
	controls?: string;
	/** 未上线时的提示说明 */
	note?: string;
}

export interface ProjectItem {
	id: string;
	title: string;
	subtitle: string;
	status: string;
	featured: boolean;
	/** 相对于 src/ 的图片路径，或以 / 开头的 public 路径，或完整 URL */
	cover: string;
	summary: string;
	highlights: string[];
	techStack: string[];
	period: string;
	devlogUrl?: string;
	repoUrl?: string;
	demoVideoUrl?: string;
	webgl?: ProjectWebGLConfig;
}

export const projects: ProjectItem[] = [
	{
		id: "unity-2d-rpg",
		title: "Unity 2D RPG",
		subtitle: "从零构建可扩展战斗与技能架构的 2D 动作 RPG",
		status: "开发中",
		featured: true,
		period: "2026.9 - 至今",
		cover: "content/posts/2026-11-25-unity-2d-rpg-devlog/cover.jpg",
		summary:
			"个人持续推进的 Unity 2D RPG 项目，重点打磨解耦的状态机、数据驱动技能树与统一伤害结算管线，并同步输出架构演进日志。",
		highlights: [
			"有限状态机（FSM）统一驱动角色移动、冲刺、攻击与动画切换",
			"基于 ScriptableObject 的数据驱动技能树与级联解锁/锁定机制",
			"冲刺与碎片技能横向联动：纯净工厂接口与跨树升级效果继承",
			"统一 AttackData 攻击数据包，收拢物理、暴击、元素与异常状态结算",
		],
		techStack: ["Unity", "C#", "2D RPG", "FSM", "ScriptableObject"],
		devlogUrl: "/posts/2026-11-25-unity-2d-rpg-devlog/",
		repoUrl: "https://github.com/Vio1etz7/RPG_Game",
		// 录制演示后填入 B站 / 视频链接
		demoVideoUrl: "",
		webgl: {
			// 将 Unity 导出的 WebGL 上传到 itch.io 后，填入 embedUrl 即可点击在线试玩
			embedUrl: "",
			aspectRatio: "16 / 9",
			controls: "WASD / 方向键移动 · 空格跳跃 · Shift 冲刺 · 技能键施放碎片",
			note: "将 Unity 导出的 WebGL 上传到 itch.io 后，填入 embedUrl 即可开启在线试玩",
		},
	},
	/*
	 * 新增项目模板（复制取消注释即可）：
	 * {
	 * 	id: "my-new-project",
	 * 	title: "项目名称",
	 * 	subtitle: "一句话定位",
	 * 	status: "已完成",
	 * 	featured: false,
	 * 	period: "2027.01 - 2027.03",
	 * 	cover: "assets/images/banner1.jpg",
	 * 	summary: "1-2 句简介，突出解决的问题与亮点。",
	 * 	highlights: [
	 * 		"技术亮点 1",
	 * 		"技术亮点 2",
	 * 	],
	 * 	techStack: ["Unity", "C#"],
	 * 	devlogUrl: "/posts/xxx/",
	 * 	repoUrl: "https://github.com/Vio1etz7/xxx",
	 * 	demoVideoUrl: "",
	 * },
	 */
];

export function getFeaturedProject(): ProjectItem | undefined {
	return projects.find((project) => project.featured) ?? projects[0];
}
