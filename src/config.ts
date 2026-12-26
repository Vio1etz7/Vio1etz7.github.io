import type {
	AnalyticsConfig,
	CommentConfig,
	ExpressiveCodeConfig,
	LicenseConfig,
	NavBarConfig,
	ProfileConfig,
	SeoConfig,
	SiteConfig,
} from "./types/config";
import { LinkPreset } from "./types/config";

export const siteConfig: SiteConfig = {
	title: "Vio1etz7",
	subtitle: "一个软工学生的博客",
	lang: "zh_CN", // Language code, e.g. 'en', 'zh_CN', 'ja', etc.
	themeColor: {
		// 固定主色：偏蓝的紫罗兰（OKLCH 色相 288，275=蓝紫，300=紫，320+ 就偏品红了）
		// 不再允许访客改色，保证品牌一致
		hue: 288, // Default hue for the theme color, from 0 to 360. e.g. red: 0, teal: 200, cyan: 250, pink: 345
		fixed: true, // Hide the theme color picker for visitors
	},
	banner: {
		enable: true,
		src: "assets/images/2.jpg", // Relative to the /src directory. Relative to the /public directory if it starts with '/'
		position: "center", // Equivalent to object-position, only supports 'top', 'center', 'bottom'. 'center' by default
		credit: {
			enable: false, // Display the credit text of the banner image
			text: "", // Credit text to be displayed
			url: "", // (Optional) URL link to the original artwork or artist's page
		},
	},
	toc: {
		enable: true, // Display the table of contents on the right side of the post
		depth: 2, // Maximum heading depth to show in the table, from 1 to 3
	},
	ogImage: {
		// 换了图记得同步改 width/height，否则平台会按错误的比例裁切
		src: "/og-banner.jpg", // public 下的路径，或外部完整 URL
		width: 1200,
		height: 630,
		alt: "Vio1etz7 - 一个软工学生的博客",
	},
	favicon: [
		// Leave this array empty to use the default favicon
		{
			src: "/favicon/favicon.png", // Path of the favicon, relative to the /public directory
			//   theme: 'light',              // (Optional) Either 'light' or 'dark', set only if you have different favicons for light and dark mode
			//   sizes: '32x32',              // (Optional) Size of the favicon, set only if you have favicons of different sizes
		},
	],
};

export const navBarConfig: NavBarConfig = {
	links: [
		LinkPreset.Home,
		{
			name: "作品集",
			url: "/projects/",
		},
		LinkPreset.Archive,
		LinkPreset.About,
		{
			name: "GitHub",
			url: "https://github.com/Vio1etz7", // Internal links should not include the base path, as it is automatically added
			external: true, // Show an external link icon and will open in a new tab
		},
	],
};

export const profileConfig: ProfileConfig = {
	avatar: "assets/images/3.jpg", // Relative to the /src directory. Relative to the /public directory if it starts with '/'
	name: "Vio1etz7",
	bio: "软件工程大三在读 · 在学游戏开发，写一些学习记录和杂谈随笔",
	links: [
		{
			name: "bilibili",
			icon: "fa6-brands:bilibili", // Visit https://icones.js.org/ for icon codes
			// You will need to install the corresponding icon set if it's not already included
			// `pnpm add @iconify-json/<icon-set-name>`
			url: "https://space.bilibili.com/384759861",
		},
		{
			name: "Steam",
			icon: "fa6-brands:steam",
			url: "https://steamcommunity.com/profiles/76561199468131280/",
		},
		{
			name: "GitHub",
			icon: "fa6-brands:github",
			url: "https://github.com/Vio1etz7",
		},
	],
};

export const licenseConfig: LicenseConfig = {
	enable: true,
	name: "CC BY-NC-SA 4.0",
	url: "https://creativecommons.org/licenses/by-nc-sa/4.0/",
};

export const expressiveCodeConfig: ExpressiveCodeConfig = {
	// Note: Some styles (such as background color) are being overridden, see the astro.config.mjs file.
	// Please select a dark theme, as this blog theme currently only supports dark background color
	theme: "github-dark",
};

export const commentConfig: CommentConfig = {
	enable: true,
	repo: "Vio1etz7/Vio1etz7.github.io",
	repoId: "R_kgDOSNdkeg",
	category: "Announcements",
	categoryId: "DIC_kwDOSNdkes4C78c2",
	mapping: "pathname",
	strict: "0",
	reactionsEnabled: "1",
	emitMetadata: "0",
	inputPosition: "top",
	theme: "preferred_color_scheme",
	lang: "zh-CN",
	loading: "lazy",
};

// 搜索引擎站长验证配置：在对应平台拿到 verification content 后填入即可，留空则不输出 meta 标签
export const seoConfig: SeoConfig = {
	googleVerification: "IwyzQ3W9zTOYiEyRunPPdJaMg_HnN3sMiHG8StPvHA8",
	bingVerification: "",
	baiduVerification: "",
};

// 访问统计配置
export const analyticsConfig: AnalyticsConfig = {
	// 前台轻量阅读量 / 总访问量统计（免注册，适配 Swup 无刷新切页）
	vercount: {
		enable: true,
	},
	// 后台流量分析（Umami Cloud 免费版）：注册后把 websiteId 填进来并将 enable 改为 true
	umami: {
		enable: true,
		websiteId: "85edb547-f733-44c9-9af3-2f10bfc4e49f",
		scriptUrl: "https://cloud.umami.is/script.js",
	},
};
