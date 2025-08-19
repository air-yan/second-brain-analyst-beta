import { App, Plugin, PluginSettingTab, Setting, TFile, TFolder, Notice, WorkspaceLeaf, Modal } from 'obsidian';
import { StatsView, STATS_VIEW_TYPE } from './stats-view';

interface SecondBrainAnalystSettings {
	outputPath: string;
	theme?: string;
	paraDirectories?: {
		projects: string[];
		areas: string[];
		resources: string[];
		archive: string[];
	};
	// 新增的默认设置
	defaultTheme?: string;
	defaultDirectories?: string[];
	defaultTimeRange?: string; // 'all' | '2weeks' | '2months' | '6months' | '1year' | '2years'
}

const DEFAULT_SETTINGS: SecondBrainAnalystSettings = {
	outputPath: '',
	theme: 'light',
	paraDirectories: {
		projects: [],
		areas: [],
		resources: [],
		archive: []
	},
	// 新增的默认设置
	defaultTheme: 'light',
	defaultDirectories: [],
	defaultTimeRange: 'all'
}

export default class SecondBrainAnalyst extends Plugin {
	settings: SecondBrainAnalystSettings;
    private themePalettes: Record<string, string[]> = {};

	async onload() {
		await this.loadSettings();

		// 注册内置主题
		this.registerBuiltinThemes();

		// 注册统计视图
		this.registerView(
			STATS_VIEW_TYPE,
			(leaf) => new StatsView(leaf, this)
		);

		// 添加命令
		this.addCommand({
			id: 'export-notes-csv',
			name: 'Export Notes Data to CSV',
			callback: () => {
				this.exportNotesToCSV();
			}
		});

		this.addCommand({
			id: 'open-stats-view',
			name: 'Open Second Brain Analytics',
			callback: () => {
				this.activateStatsView();
			}
		});

		this.addCommand({
			id: 'update-data-collection',
			name: 'Update Data Collection',
			callback: () => {
				this.collectAndStoreData();
			}
		});

		// 添加设置选项卡
		this.addSettingTab(new SecondBrainAnalystSettingTab(this.app, this));

		// 启动时自动收集数据（延迟执行，避免影响启动速度）
		setTimeout(() => this.collectAndStoreData(), 3000);
	}

	onunload() {
		this.app.workspace.detachLeavesOfType(STATS_VIEW_TYPE);
	}

	getSelectedTheme(): string | undefined {
		// 避免返回 'dark' 作为显式选择，以便深浅色由 Obsidian 外观驱动
		const t = this.settings.theme || 'light';
		return t === 'dark' ? 'light' : t;
	}

	setSelectedTheme(theme: string) {
		this.settings.theme = theme;
		this.saveSettings();
	}

	getThemePalette(theme?: string): string[] {
		const name = theme || this.getSelectedTheme() || 'light';
		return this.themePalettes[name] || [];
	}

	getParaDirectories() {
		return this.settings.paraDirectories;
	}

	// 获取默认设置的方法
	getDefaultTheme(): string {
		return this.settings.defaultTheme || 'light';
	}

	getDefaultDirectories(): string[] {
		return this.settings.defaultDirectories || [];
	}

	getDefaultTimeRange(): string {
		return this.settings.defaultTimeRange || 'all';
	}

	private registerBuiltinThemes() {
		const palettes: Record<string, string[]> = {
			light: ['#5470c6','#91cc75','#fac858','#ee6666','#73c0de','#3ba272','#fc8452','#9a60b4','#ea7ccc'],
			// dark 仍然保留调色板供自动选择，但不暴露为下拉可选项
			dark: ['#4992ff','#7cffb2','#fddd60','#ff6e76','#58d9f9','#05c091','#ff8a45','#8d48e3','#dd79ff'],
			vintage: ['#d87c7c','#919e8b','#d7ab82','#6e7074','#61a0a8','#efa18d','#787464','#cc7e63','#724e58','#4b565b'],
			macarons: ['#2ec7c9','#b6a2de','#5ab1ef','#ffb980','#d87a80','#8d98b3','#e5cf0d','#97b552','#95706d','#dc69aa'],
			infographic: ['#C1232B','#27727B','#FCCE10','#E87C25','#B5C334','#FE8463','#9BCA63','#FAD860','#F3A43B','#60C0DD','#D7504B','#C6E579','#F4E001','#F0805A','#26C0C0'],
			shine: ['#c12e34','#e6b600','#0098d9','#2b821d','#005eaa','#339ca8','#cda819','#32a487'],
			roma: ['#E01F54','#001852','#f5e8c8','#B8D3E4','#C6B38E','#A4D8C2','#F3D999','#D3758F','#DCB5C9','#2E4783','#82B6E9','#FF6347','#A092F1','#0AAF9F','#EAF889'],
			walden: ['#3fb1e3','#6be6c1','#626c91','#a0a7e6','#c4ebad','#96dee8'],
			westeros: ['#516b91','#59c4e6','#edafda','#93b7e3','#a5e7f0','#cbb0e3']
		};
		this.themePalettes = palettes;
		// 如页面存在 echarts 全局对象，注册主题（Obsidian中已打包）
		// @ts-ignore
		if ((window as any).echarts && (window as any).echarts.registerTheme) {
			Object.entries(palettes).forEach(([name, color]) => {
				// @ts-ignore
				(window as any).echarts.registerTheme(name, { color });
			});
		}
	}

	async activateStatsView() {
		const { workspace } = this.app;

		let leaf: WorkspaceLeaf | null = null;
		const leaves = workspace.getLeavesOfType(STATS_VIEW_TYPE);

		if (leaves.length > 0) {
			// 如果已经有统计视图，激活它
			leaf = leaves[0];
		} else {
			// 在主编辑区域创建新的统计视图（而不是右侧边栏）
			leaf = workspace.getLeaf('tab');
			await leaf.setViewState({ type: STATS_VIEW_TYPE, active: true });
		}

		// 激活视图
		workspace.revealLeaf(leaf);
	}

	async loadSettings() {
		this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
	}

	async saveSettings() {
		await this.saveData(this.settings);
	}

	async collectAndStoreData() {
		try {
			//
			const csvData = await this.generateCSVData();
			const filename = `${this.getCurrentDate()}.csv`;
			
			// 获取插件数据目录路径
			const dataPath = `${this.app.vault.configDir}/plugins/second-brain-analyst/data`;
			
			// 确保数据目录存在
			if (!await this.app.vault.adapter.exists(dataPath)) {
				await this.app.vault.adapter.mkdir(dataPath);
			}
			
			// 保存数据到插件配置目录
			const filePath = `${dataPath}/${filename}`;
			await this.app.vault.adapter.write(filePath, csvData);
			
			//
		} catch (error) {
			console.error('[SecondBrainAnalyst] 数据收集失败:', error);
		}
	}

	async getStoredDataFiles(): Promise<string[]> {
		try {
			const dataPath = `${this.app.vault.configDir}/plugins/second-brain-analyst/data`;
			if (!await this.app.vault.adapter.exists(dataPath)) {
				return [];
			}
			
			const files = await this.app.vault.adapter.list(dataPath);
			return files.files
				.filter(file => file.endsWith('.csv'))
				.map(file => file.replace(`${dataPath}/`, ''))
				.sort()
				.reverse(); // 最新日期在前
		} catch (error) {
			console.error('[SecondBrainAnalyst] 获取存储文件列表失败:', error);
			return [];
		}
	}

	async getLatestStoredData(): Promise<string | null> {
		try {
			const files = await this.getStoredDataFiles();
			if (files.length === 0) {
				return null;
			}
			
			const latestFile = files[0];
			const dataPath = `${this.app.vault.configDir}/plugins/second-brain-analyst/data`;
			const filePath = `${dataPath}/${latestFile}`;
			
			return await this.app.vault.adapter.read(filePath);
		} catch (error) {
			console.error('[SecondBrainAnalyst] 读取最新存储数据失败:', error);
			return null;
		}
	}

	async exportNotesToCSV() {
		try {
			const csvData = await this.generateCSVData();
			// 导出命令遵循需求：使用 fact_note_YYYY-MM-DD.csv 命名
			const filename = `fact_note_${this.getCurrentDate()}.csv`;

			// 处理用户配置的输出目录（相对于 vault 根目录）
			const configured = (this.settings.outputPath || '').trim();
			const normalizedDir = configured
				.replace(/\\/g, '/')
				.replace(/^\/+/, '')
				.replace(/\/+$/, '');

			const targetDir = normalizedDir; // 可能为空字符串，表示根目录
			const targetPath = targetDir ? `${targetDir}/${filename}` : filename;

			// 如配置了目录，确保目录存在
			if (targetDir && !(await this.app.vault.adapter.exists(targetDir))) {
				await this.app.vault.adapter.mkdir(targetDir);
			}

			// 覆盖同名文件（当日重复导出）
			await this.app.vault.adapter.write(targetPath, csvData);
			new Notice(`CSV 文件已生成: ${targetPath}`);
		} catch (error) {
			console.error('CSV 导出失败:', error);
			new Notice('CSV 导出失败，请查看控制台');
		}
	}

	async generateCSVData(): Promise<string> {
		const files = this.app.vault.getMarkdownFiles();
		const csvRows: string[] = [];
		const totalFiles = files.length;
		
		// 创建一个持续的进度通知
		let progressNotice = new Notice(`正在处理文件... (0/${totalFiles})`, 0); // 0 表示不自动消失
		
		// CSV 标题行
		const headers = [
			'记录日期',
			'笔记名称', 
			'笔记FQN',
			'笔记全路径',
			'笔记一级目录',
			'笔记二级目录',
			'笔记三级目录',
			'Backlinks数量',
			'Outgoing Links数量',
			'字符数量',
			'单词数量',
			'Tag数量',
			'Tag List',
			'笔记创建日期',
			'笔记更新日期'
		];
		
		csvRows.push(this.arrayToCSV(headers));
		
		const recordDate = this.getCurrentDate();
		
		for (let i = 0; i < files.length; i++) {
			const file = files[i];
			
			// 更新进度通知（保持长度一致，避免抖动）
			progressNotice.setMessage(`正在处理文件... (${i + 1}/${totalFiles})`);
			const fileCache = this.app.metadataCache.getFileCache(file);
			const content = await this.app.vault.read(file);
			
			// 解析路径信息
			const pathParts = file.path.split('/');
			const fileName = file.basename;
			const fullPath = file.path;
			
			// 获取目录层级
			const level1Dir = pathParts.length > 1 ? pathParts[0] : '';
			const level2Dir = pathParts.length > 2 ? pathParts[1] : '';
			const level3Dir = pathParts.length > 3 ? pathParts[2] : '';
			
			// 获取链接信息 - 只使用官方API，保证速度
			const backlinks = this.getBacklinksCount(file);
			const outgoingLinks = this.getOutgoingLinksCount(fileCache);
			
			// 统计字符和单词数量
			const charCount = content.length;
			const wordCount = this.getWordCount(content);
			
			// 获取标签信息
			const tagInfo = this.getTagInfo(fileCache);
			
			// 获取文件时间信息
			const stat = file.stat;
			const createDate = this.formatDate(new Date(stat.ctime));
			const updateDate = this.formatDate(new Date(stat.mtime));
			
			const row = [
				recordDate,
				fileName,
				file.name, // FQN，使用完整文件名（包含扩展名）
				fullPath,
				level1Dir,
				level2Dir,
				level3Dir,
				backlinks.toString(),
				outgoingLinks.toString(),
				charCount.toString(),
				wordCount.toString(),
				tagInfo.count.toString(),
				tagInfo.list,
				createDate,
				updateDate
			];
			
			csvRows.push(this.arrayToCSV(row));
		}
		
		// 关闭进度通知
		progressNotice.hide();
		
		return csvRows.join('\n');
	}
	
	getBacklinksCount(file: TFile): number {
		// 方法1：使用resolvedLinks
		try {
			const resolvedLinks = this.app.metadataCache.resolvedLinks;
			let count = 0;
			for (const filePath in resolvedLinks) {
				if (resolvedLinks[filePath][file.path]) {
					count++;
				}
			}
			if (count > 0) {
				return count;
			}
		} catch (error) {
			console.error(`获取 ${file.basename} 的 backlinks 时出错:`, error);
		}
		
		// 方法2：通过resolvedLinks逆向查找
		const resolvedLinks = this.app.metadataCache.resolvedLinks;
		let count = 0;
		for (const sourcePath in resolvedLinks) {
			const links = resolvedLinks[sourcePath];
			if (links && links[file.path]) {
				count++;
			}
		}
		
		// 方法3：若为特定文件也不再打印调试信息
		
		return count;
	}
	

	
	getOutgoingLinksCount(fileCache: any): number {
		if (!fileCache || !fileCache.links) {
			return 0;
		}
		return fileCache.links.length;
	}
	
	getTagInfo(fileCache: any): { count: number; list: string } {
		const tags: string[] = [];
		
		// 获取文档中的所有标签
		if (fileCache && fileCache.tags) {
			for (const tagCache of fileCache.tags) {
				if (tagCache.tag) {
					tags.push(tagCache.tag);
				}
			}
		}
		
		// 从frontmatter中获取标签
		if (fileCache && fileCache.frontmatter && fileCache.frontmatter.tags) {
			const frontmatterTags = fileCache.frontmatter.tags;
			if (Array.isArray(frontmatterTags)) {
				// 如果是数组形式
				for (const tag of frontmatterTags) {
					const tagStr = tag.toString();
					if (tagStr && !tags.includes(tagStr)) {
						tags.push(tagStr.startsWith('#') ? tagStr : `#${tagStr}`);
					}
				}
			} else if (typeof frontmatterTags === 'string') {
				// 如果是字符串形式，按逗号或空格分割
				const tagList = frontmatterTags.split(/[,\s]+/).filter(t => t.trim());
				for (const tag of tagList) {
					const tagStr = tag.trim();
					if (tagStr && !tags.includes(tagStr)) {
						tags.push(tagStr.startsWith('#') ? tagStr : `#${tagStr}`);
					}
				}
			}
		}
		
		// 去重并排序
		const uniqueTags = Array.from(new Set(tags)).sort();
		
		return {
			count: uniqueTags.length,
			list: uniqueTags.join(', ')
		};
	}
	
	getWordCount(content: string): number {
		// 移除 Markdown 语法和特殊字符，然后计算单词数
		const cleanContent = content
			.replace(/#{1,6}\s/g, '') // 移除标题标记
			.replace(/\*\*([^*]+)\*\*/g, '$1') // 移除粗体标记
			.replace(/\*([^*]+)\*/g, '$1') // 移除斜体标记
			.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1') // 移除链接，保留文本
			.replace(/```[\s\S]*?```/g, '') // 移除代码块
			.replace(/`([^`]+)`/g, '$1') // 移除行内代码标记
			.replace(/[^\w\s\u4e00-\u9fff]/g, ' ') // 保留字母、数字、空格和中文字符
			.replace(/\s+/g, ' ') // 合并多个空格
			.trim();
		
		if (!cleanContent) return 0;
		
		// 分别计算英文单词和中文字符
		const englishWords = cleanContent.match(/[a-zA-Z]+/g) || [];
		const chineseChars = cleanContent.match(/[\u4e00-\u9fff]/g) || [];
		
		return englishWords.length + chineseChars.length;
	}
	
	private arrayToCSV(array: string[]): string {
		return array.map(field => {
			// 如果字段包含逗号、引号或换行符，需要用引号包围并转义内部引号
			if (field.includes(',') || field.includes('"') || field.includes('\n')) {
				return `"${field.replace(/"/g, '""')}"`;
			}
			return field;
		}).join(',');
	}
	
	private getCurrentDate(): string {
		const now = new Date();
		const year = now.getFullYear();
		const month = String(now.getMonth() + 1).padStart(2, '0');
		const day = String(now.getDate()).padStart(2, '0');
		return `${year}-${month}-${day}`;
	}
	
	private formatDate(date: Date): string {
		const year = date.getFullYear();
		const month = String(date.getMonth() + 1).padStart(2, '0');
		const day = String(date.getDate()).padStart(2, '0');
		const hours = String(date.getHours()).padStart(2, '0');
		const minutes = String(date.getMinutes()).padStart(2, '0');
		const seconds = String(date.getSeconds()).padStart(2, '0');
		return `${year}-${month}-${day} ${hours}:${minutes}:${seconds}`;
	}
}

class SecondBrainAnalystSettingTab extends PluginSettingTab {
	plugin: SecondBrainAnalyst;

	constructor(app: App, plugin: SecondBrainAnalyst) {
		super(app, plugin);
		this.plugin = plugin;
	}

	display(): void {
		const {containerEl} = this;

		containerEl.empty();

		containerEl.createEl('h2', {text: 'Second Brain Analyst Settings'});

		new Setting(containerEl)
			.setName('Output Path')
			.setDesc('CSV file output path (leave empty to use vault root)')
			.addText(text => text
				.setPlaceholder('e.g., exports/')
				.setValue(this.plugin.settings.outputPath)
				.onChange(async (value) => {
					this.plugin.settings.outputPath = value;
					await this.plugin.saveSettings();
				}));

		// Default Filter Settings
		containerEl.createEl('h3', {text: 'Default Filter Settings'});
		containerEl.createEl('p', {text: 'Configure default values for filters when opening the plugin. These settings will be automatically applied each time you open the analytics view.'});

		// Default Theme Setting
		new Setting(containerEl)
			.setName('Default Theme')
			.setDesc('Choose the default ECharts theme for visualizations')
			.addDropdown(dropdown => {
				dropdown.addOptions({
					'light': 'Light',
					'dark': 'Dark',
					'vintage': 'Vintage',
					'macarons': 'Macarons',
					'infographic': 'Infographic',
					'shine': 'Shine',
					'roma': 'Roma',
					'walden': 'Walden',
					'westeros': 'Westeros'
				});
				dropdown.setValue(this.plugin.settings.defaultTheme || 'light');
				dropdown.onChange(async (value) => {
					this.plugin.settings.defaultTheme = value;
					await this.plugin.saveSettings();
				});
			});

		// Default Time Range Setting
		new Setting(containerEl)
			.setName('Default Time Range')
			.setDesc('Choose the default time range for data analysis')
			.addDropdown(dropdown => {
				dropdown.addOptions({
					'all': 'All Time',
					'2weeks': 'Recent 2 Weeks',
					'2months': 'Recent 2 Months',
					'6months': 'Recent 6 Months',
					'1year': 'Recent 1 Year',
					'2years': 'Recent 2 Years'
				});
				dropdown.setValue(this.plugin.settings.defaultTimeRange || 'all');
				dropdown.onChange(async (value) => {
					this.plugin.settings.defaultTimeRange = value;
					await this.plugin.saveSettings();
				});
			});

		// Default Directory Filter Setting
		this.createDefaultDirectorySetting(containerEl);

		// PARA Directory Configuration
		containerEl.createEl('h3', {text: 'PARA Method Directory Configuration'});
		containerEl.createEl('p', {text: 'Configure root directories for PARA method analysis. Multiple folders can be selected for each category for funnel chart visualization.'});

		this.createParaDirectorySetting(containerEl, 'Projects', 'projects', 'Active projects and current work directories');
		this.createParaDirectorySetting(containerEl, 'Areas', 'areas', 'Ongoing areas of responsibility and focus directories');
		this.createParaDirectorySetting(containerEl, 'Resources', 'resources', 'Reference materials and future utility directories');
		this.createParaDirectorySetting(containerEl, 'Archive', 'archive', 'Completed or inactive content from other categories');
	}

	private createDefaultDirectorySetting(containerEl: HTMLElement) {
		const setting = new Setting(containerEl)
			.setName('Default Directory Filter')
			.setDesc('Choose default directories to filter by when opening the plugin (affects all analytics)');

		// Create current selection display area
		const selectedContainer = containerEl.createDiv('default-dirs-selected');
		selectedContainer.style.marginBottom = '10px';
		selectedContainer.style.padding = '8px';
		selectedContainer.style.border = '1px solid var(--background-modifier-border)';
		selectedContainer.style.borderRadius = '4px';
		selectedContainer.style.backgroundColor = 'var(--background-secondary)';

		this.updateDefaultDirsDisplay(selectedContainer);

		// Add select button
		setting.addButton(button => {
			button.setButtonText('Select Default Directories')
			.onClick(() => {
				this.showDefaultDirectorySelector(() => {
					this.updateDefaultDirsDisplay(selectedContainer);
				});
			});
		});

		// Add clear button
		setting.addButton(button => {
			button.setButtonText('Clear')
			.onClick(async () => {
				this.plugin.settings.defaultDirectories = [];
				await this.plugin.saveSettings();
				this.updateDefaultDirsDisplay(selectedContainer);
			});
		});
	}

	private updateDefaultDirsDisplay(container: HTMLElement) {
		container.empty();
		
		if (!this.plugin.settings.defaultDirectories || this.plugin.settings.defaultDirectories.length === 0) {
			container.createEl('span', {text: 'No default directories selected (will show all directories)', cls: 'para-no-selection'});
			return;
		}

		this.plugin.settings.defaultDirectories.forEach(dir => {
			const dirElement = container.createEl('span', {text: dir, cls: 'para-selected-dir'});
			dirElement.style.display = 'inline-block';
			dirElement.style.margin = '2px 4px 2px 0';
			dirElement.style.padding = '2px 8px';
			dirElement.style.backgroundColor = 'var(--interactive-accent)';
			dirElement.style.color = 'var(--text-on-accent)';
			dirElement.style.borderRadius = '4px';
			dirElement.style.fontSize = '12px';
		});
	}

	private async showDefaultDirectorySelector(onUpdate: () => void) {
		// 获取所有一级目录
		const files = this.app.vault.getAllLoadedFiles();
		const directories = files
			.filter(file => file instanceof TFolder && file.path !== '')
			.map(file => file.path)
			.filter(path => !path.includes('/')) // 只要一级目录
			.sort();

		// 创建选择器Modal
		const modal = new DefaultDirectorySelectorModal(this.app, directories, 
			this.plugin.settings.defaultDirectories || [], async (selectedDirs) => {
			this.plugin.settings.defaultDirectories = selectedDirs;
			await this.plugin.saveSettings();
			onUpdate();
		});
		modal.open();
	}

	private createParaDirectorySetting(containerEl: HTMLElement, displayName: string, key: keyof typeof this.plugin.settings.paraDirectories, description: string) {
		const setting = new Setting(containerEl)
			.setName(displayName)
			.setDesc(description);

		// Create current selection display area
		const selectedContainer = containerEl.createDiv('para-selected-dirs');
		selectedContainer.style.marginBottom = '10px';
		selectedContainer.style.padding = '8px';
		selectedContainer.style.border = '1px solid var(--background-modifier-border)';
		selectedContainer.style.borderRadius = '4px';
		selectedContainer.style.backgroundColor = 'var(--background-secondary)';

		this.updateSelectedDirsDisplay(selectedContainer, key);

		// Add select button
		setting.addButton(button => {
			button.setButtonText('Select Directories')
			.onClick(() => {
				this.showDirectorySelector(key, () => {
					this.updateSelectedDirsDisplay(selectedContainer, key);
				});
			});
		});

		// Add clear button
		setting.addButton(button => {
			button.setButtonText('Clear')
			.onClick(async () => {
				if (!this.plugin.settings.paraDirectories) {
					this.plugin.settings.paraDirectories = {
						projects: [], areas: [], resources: [], archive: []
					};
				}
				this.plugin.settings.paraDirectories[key] = [];
				await this.plugin.saveSettings();
				this.updateSelectedDirsDisplay(selectedContainer, key);
			});
		});
	}

	private updateSelectedDirsDisplay(container: HTMLElement, key: keyof typeof this.plugin.settings.paraDirectories) {
		container.empty();
		
		if (!this.plugin.settings.paraDirectories || !this.plugin.settings.paraDirectories[key] || this.plugin.settings.paraDirectories[key].length === 0) {
			container.createEl('span', {text: 'No directories selected', cls: 'para-no-selection'});
			return;
		}

		const dirs = this.plugin.settings.paraDirectories[key];
		dirs.forEach(dir => {
			const dirTag = container.createEl('span', {text: dir, cls: 'para-dir-tag'});
			dirTag.style.display = 'inline-block';
			dirTag.style.margin = '2px 4px 2px 0';
			dirTag.style.padding = '2px 8px';
			dirTag.style.backgroundColor = 'var(--interactive-accent)';
			dirTag.style.color = 'var(--text-on-accent)';
			dirTag.style.borderRadius = '12px';
			dirTag.style.fontSize = '12px';
		});
	}

	private async showDirectorySelector(key: keyof typeof this.plugin.settings.paraDirectories, onUpdate: () => void) {
		// 获取所有一级目录
		const files = this.app.vault.getAllLoadedFiles();
		const directories = files
			.filter(file => file instanceof TFolder && file.path !== '')
			.map(file => file.path)
			.filter(path => !path.includes('/')) // 只要一级目录
			.sort();

		// 创建选择器Modal
		const modal = new DirectorySelectorModal(this.app, directories, 
			this.plugin.settings.paraDirectories?.[key] || [], 
			async (selectedDirs) => {
				if (!this.plugin.settings.paraDirectories) {
					this.plugin.settings.paraDirectories = {
						projects: [], areas: [], resources: [], archive: []
					};
				}
				this.plugin.settings.paraDirectories[key] = selectedDirs;
				await this.plugin.saveSettings();
				onUpdate();
			}
		);
		modal.open();
	}
}

class DirectorySelectorModal extends Modal {
	directories: string[];
	selectedDirs: string[];
	onSubmit: (selectedDirs: string[]) => void;

	constructor(app: App, directories: string[], currentSelection: string[], onSubmit: (selectedDirs: string[]) => void) {
		super(app);
		this.directories = directories;
		this.selectedDirs = [...currentSelection];
		this.onSubmit = onSubmit;
	}

	onOpen() {
		const { contentEl } = this;
		contentEl.empty();

		contentEl.createEl('h2', { text: 'Select Directories' });
		contentEl.createEl('p', { text: 'Choose root directories to include in this PARA category (multiple selection allowed):' });

		const checkboxContainer = contentEl.createDiv('directory-checkbox-container');
		checkboxContainer.style.maxHeight = '300px';
		checkboxContainer.style.overflowY = 'auto';
		checkboxContainer.style.border = '1px solid var(--background-modifier-border)';
		checkboxContainer.style.borderRadius = '4px';
		checkboxContainer.style.padding = '8px';
		checkboxContainer.style.marginBottom = '16px';

		this.directories.forEach(dir => {
			const checkboxWrapper = checkboxContainer.createDiv('checkbox-wrapper');
			checkboxWrapper.style.display = 'flex';
			checkboxWrapper.style.alignItems = 'center';
			checkboxWrapper.style.padding = '4px 0';

			const checkbox = checkboxWrapper.createEl('input', { type: 'checkbox' });
			checkbox.checked = this.selectedDirs.includes(dir);
			checkbox.style.marginRight = '8px';

			const label = checkboxWrapper.createEl('label', { text: dir });
			label.style.cursor = 'pointer';
			label.style.flex = '1';

			checkbox.addEventListener('change', () => {
				if (checkbox.checked) {
					if (!this.selectedDirs.includes(dir)) {
						this.selectedDirs.push(dir);
					}
				} else {
					this.selectedDirs = this.selectedDirs.filter(d => d !== dir);
				}
			});

			label.addEventListener('click', () => {
				checkbox.checked = !checkbox.checked;
				checkbox.dispatchEvent(new Event('change'));
			});
		});

		const buttonContainer = contentEl.createDiv('button-container');
		buttonContainer.style.display = 'flex';
		buttonContainer.style.justifyContent = 'flex-end';
		buttonContainer.style.gap = '8px';

		const cancelButton = buttonContainer.createEl('button', { text: 'Cancel' });
		cancelButton.addEventListener('click', () => {
			this.close();
		});

		const confirmButton = buttonContainer.createEl('button', { text: 'Confirm' });
		confirmButton.style.backgroundColor = 'var(--interactive-accent)';
		confirmButton.style.color = 'var(--text-on-accent)';
		confirmButton.addEventListener('click', () => {
			this.onSubmit(this.selectedDirs);
			this.close();
		});
	}

	onClose() {
		const { contentEl } = this;
		contentEl.empty();
	}
}

class DefaultDirectorySelectorModal extends Modal {
	directories: string[];
	selectedDirs: string[];
	onSubmit: (selectedDirs: string[]) => void;

	constructor(app: App, directories: string[], currentSelection: string[], onSubmit: (selectedDirs: string[]) => void) {
		super(app);
		this.directories = directories;
		this.selectedDirs = [...currentSelection];
		this.onSubmit = onSubmit;
	}

	onOpen() {
		const { contentEl } = this;
		contentEl.empty();

		contentEl.createEl('h2', { text: 'Select Default Directory Filter' });
		contentEl.createEl('p', { text: 'Choose default directories to filter by when opening the plugin. Leave empty to show all directories by default.' });

		const checkboxContainer = contentEl.createDiv('directory-checkbox-container');
		checkboxContainer.style.maxHeight = '300px';
		checkboxContainer.style.overflowY = 'auto';
		checkboxContainer.style.border = '1px solid var(--background-modifier-border)';
		checkboxContainer.style.borderRadius = '4px';
		checkboxContainer.style.padding = '8px';

		this.directories.forEach(dir => {
			const checkboxWrapper = checkboxContainer.createDiv('checkbox-wrapper');
			checkboxWrapper.style.display = 'flex';
			checkboxWrapper.style.alignItems = 'center';
			checkboxWrapper.style.marginBottom = '8px';

			const checkbox = checkboxWrapper.createEl('input', { type: 'checkbox' });
			checkbox.checked = this.selectedDirs.includes(dir);

			const label = checkboxWrapper.createEl('label', { text: dir });
			label.style.marginLeft = '8px';
			label.style.cursor = 'pointer';

			checkbox.addEventListener('change', () => {
				if (checkbox.checked) {
					if (!this.selectedDirs.includes(dir)) {
						this.selectedDirs.push(dir);
					}
				} else {
					this.selectedDirs = this.selectedDirs.filter(d => d !== dir);
				}
			});

			label.addEventListener('click', () => {
				checkbox.checked = !checkbox.checked;
				checkbox.dispatchEvent(new Event('change'));
			});
		});

		const buttonContainer = contentEl.createDiv('button-container');
		buttonContainer.style.display = 'flex';
		buttonContainer.style.justifyContent = 'flex-end';
		buttonContainer.style.gap = '8px';

		const cancelButton = buttonContainer.createEl('button', { text: 'Cancel' });
		cancelButton.addEventListener('click', () => {
			this.close();
		});

		const confirmButton = buttonContainer.createEl('button', { text: 'Confirm' });
		confirmButton.style.backgroundColor = 'var(--interactive-accent)';
		confirmButton.style.color = 'var(--text-on-accent)';
		confirmButton.addEventListener('click', () => {
			this.onSubmit(this.selectedDirs);
			this.close();
		});
	}

	onClose() {
		const { contentEl } = this;
		contentEl.empty();
	}
}
