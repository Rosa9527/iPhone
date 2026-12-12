// 小红书搜索与剧情热搜。所有数据随当前聊天存档，搜索词只保留在可清空的历史里。
const IPHONE_XHS_SEARCH_LIMIT = 60;
const IPHONE_XHS_HOT_LIMIT = 10;

function iphoneXhsSearchWord(value) {
  return typeof value === 'string' ? Array.from(value.replace(/\s+/g, ' ').trim())
    .slice(0, IPHONE_XHS_SEARCH_LIMIT).join('') : '';
}

function iphoneXhsWordKey(word) {
  return iphoneXhsSearchWord(word).normalize('NFKC').toLowerCase().replace(/^#+/, '').trim();
}

function iphoneXhsSearchHistory(words) {
  const unique = new Map();
  for (const value of Array.isArray(words) ? words : []) {
    const key = iphoneXhsWordKey(value);
    if (key && !unique.has(key)) unique.set(key, iphoneXhsSearchWord(value));
    if (unique.size >= 12) break;
  }
  return [...unique.values()];
}

// 临时搜索结果独立限量，刷搜索不会挤掉原有笔记。互动后按普通笔记保留。
function iphoneXhsOnlySearched(note) {
  return Boolean(note.searchKey) && note.authorId !== '__me__' && !note.likeMine && !note.collectMine
    && !note.comments.some(comment => comment.mine);
}

function iphoneXhsTrimNotes(notes) {
  let normal = 0;
  let searched = 0;
  const keep = [];
  for (let i = notes.length - 1; i >= 0; i--) {
    const note = notes[i];
    if (iphoneXhsOnlySearched(note) ? ++searched <= 36 : ++normal <= 200) keep.push(note);
  }
  return keep.reverse();
}

function iphoneXhsNormalizeBoard(raw) {
  const topics = [];
  const seen = new Set();
  for (const item of Array.isArray(raw?.topics) ? raw.topics : []) {
    const word = iphoneXhsSearchWord(item?.word);
    const key = iphoneXhsWordKey(word);
    if (!key || seen.has(key) || word.length > 32) continue;
    seen.add(key);
    topics.push({ word, badge: ['新', '热', '爆', '沸'].includes(item.badge) ? item.badge : '' });
    if (topics.length === IPHONE_XHS_HOT_LIMIT) break;
  }
  return { topics, ts: Number(raw?.ts) || 0, story: String(raw?.story || '') };
}

function iphoneXhsParseHotTopics(reply) {
  const topics = [];
  for (const raw of String(reply ?? '').split(/\r?\n/)) {
    const line = raw.trim().replace(/\*\*/g, '');
    const match = line.match(/^(?:[-•]\s*|\d{1,2}[.、)．:：\s]+)?(?:热搜|话题|词条)\s*[:：]\s*(.+)$/)
      || line.match(/^(?:\d{1,2}[.、)．:：\s]+|[-•]\s+)(.+)$/);
    if (!match) continue;
    const [word, badge] = match[1].split(/[|｜]/).map(part => part.trim());
    topics.push({ word: word.replace(/^#+|#+$/g, ''), badge });
  }
  return iphoneXhsNormalizeBoard({ topics }).topics;
}

function iphoneXhsHeat(note) {
  return iphoneXhsLikeCount(note) + iphoneXhsCollectCount(note) + note.comments.length;
}

function iphoneXhsLocalTopics(data) {
  const scores = new Map();
  for (const note of data.notes) {
    if (note.private || iphoneXhsOnlySearched(note)) continue;
    for (const topic of note.topics.length ? note.topics : [note.title]) {
      scores.set(topic, (scores.get(topic) || 0) + iphoneXhsHeat(note));
    }
  }
  const topics = [...scores].sort((a, b) => b[1] - a[1]).map(([word]) => ({ word }));
  return iphoneXhsNormalizeBoard({ topics }).topics;
}

// 与生成使用同一段可见历史，跳过 TT 按需加载的空槽和手机自己的记录楼层。
function iphoneXhsStoryKey() {
  const ctx = iphoneGetContextSafe();
  const preset = iphoneGetXhsPreset();
  const history = iphoneXhsHistory(ctx, preset.historyFloors);
  return iphoneHashToHex(JSON.stringify([ctx?.name1, ctx?.name2, preset.worldBook, history]));
}

function iphoneXhsModelReady() {
  const settings = iphoneGetSettings();
  return Boolean(iphoneGetApiBase(settings) && String(settings.model || '').trim());
}

async function iphoneXhsRefreshHotBoard() {
  const checkChat = iphoneCaptureChat();
  const story = iphoneXhsStoryKey();
  const preset = iphoneGetXhsPreset();
  const { worldText, tavernText } = await iphoneXhsCollectContext({ ...preset, latestFloor: false });
  checkChat();
  const previous = iphoneGetXhsData().hotBoard.topics.map(item => item.word);
  const system = [
    '你负责剧情世界内的小红书热搜榜。只写普通网友可能公开看到、讨论的内容。世界书与剧情仅提供背景，禁止泄露私聊、隐藏身份、心理活动、未公开情节或玩家个人信息。',
    '根据最近公开事件、同城生活、时代背景与流行文化拟 10 个不同的搜索词，按热度从高到低排列。没有公开事件就根据世界设定推演日常热点，不要编造主角的经历。',
    '每个词 4~18 字，简短具体，适合点击搜索。每行严格写「热搜：词条｜标记」。标记只能是新、热、沸、爆或留空，不要写序言与解释。',
    worldText && '<world_info>\n' + worldText + '\n</world_info>',
    tavernText && '<tavern_context>\n' + tavernText + '\n</tavern_context>',
  ].filter(Boolean).join('\n\n');
  const reply = await iphoneRequestChatCompletion(iphoneGetSettings(), [
    { role: 'system', content: system },
    { role: 'user', content: '生成此刻的热搜榜。' + (previous.length ? '变换角度，避免照抄上次的榜单：' + previous.join('、') : '') },
  ]);
  checkChat();
  if (story !== iphoneXhsStoryKey()) throw new Error('剧情已变化，请重新刷新。');
  const topics = iphoneXhsParseHotTopics(reply);
  if (!topics.length) throw new Error('模型未返回有效的热搜词。');
  const data = iphoneGetXhsData();
  data.hotBoard = { topics, ts: Date.now(), story };
  iphoneSetXhsData(null, data);
}

function iphoneXhsSearchResults(data, query, order) {
  const key = iphoneXhsWordKey(query);
  if (!key) return [];
  const hash = iphoneHashToHex(key);
  const terms = key.split(' ');
  const matches = [];
  for (const note of data.notes) {
    if (note.private) continue;
    const author = iphoneXhsAuthorOf(data, note);
    const title = [note.title, ...note.topics].join(' ').normalize('NFKC').toLowerCase();
    const haystack = [title, note.text, author.name, author.xhsId, note.location].join(' ').normalize('NFKC').toLowerCase();
    const generated = note.searchKey === hash;
    if (!generated && !terms.every(term => haystack.includes(term))) continue;
    const score = order === '最热' ? iphoneXhsHeat(note)
      : order === '最新' ? 0 : generated ? 2 : title.includes(key) ? 1 : 0;
    matches.push({ note, score });
  }
  return matches.sort((a, b) => b.score - a.score || b.note.ts - a.note.ts).map(item => item.note);
}

// 搜索页与详情页独立，返回时保留关键词、排序和滚动位置。
function iphoneXhsBuildSearchView({ icons, screen, onOpenNote, onClose }) {
  const view = document.createElement('section');
  view.className = 'iphone-xhs__search';
  view.setAttribute('aria-label', '搜索与剧情热搜');
  view.innerHTML = `
    <form class="iphone-xhs__search-bar" role="search">
      <button type="button" data-back aria-label="返回">${icons.back}</button>
      <div>${icons.search}
        <input aria-label="搜索笔记" maxlength="${IPHONE_XHS_SEARCH_LIMIT}" inputmode="search" enterkeyhint="search" autocomplete="off" placeholder="搜索笔记、话题或博主">
        <button type="button" data-clear aria-label="清除关键词" hidden>${icons.close}</button>
      </div>
      <button type="submit">搜索</button>
    </form>
    <div class="iphone-xhs__scroll"></div>`;
  const form = view.querySelector('form');
  const input = form.querySelector('input');
  const clear = form.querySelector('[data-clear]');
  const scroll = view.querySelector('.iphone-xhs__scroll');
  let composing = false;
  let query = '';
  let order = '综合';
  let requestId = 0;
  let loading = false;
  let failed = false;
  let hotLoading = false;
  let hotFailed = false;

  function add(parent, tag, cls, text) {
    const el = document.createElement(tag);
    if (cls) el.className = 'iphone-xhs__' + cls;
    if (text) el.textContent = text;
    parent.appendChild(el);
    return el;
  }

  function button(parent, cls, text, action) {
    const el = add(parent, 'button', cls, text);
    el.type = 'button';
    el.addEventListener('click', action);
    return el;
  }

  function renderBoard(data) {
    if (data.searchHistory.length) {
      const history = add(scroll, 'div', 'search-history');
      const head = add(history, 'div', 'search-head');
      add(head, 'strong', '', '搜索历史');
      button(head, '', '清空', () => {
        iphoneSetXhsData(null, { ...iphoneGetXhsData(), searchHistory: [] });
        render();
      });
      const chips = add(history, 'div', 'search-chips');
      for (const word of data.searchHistory) button(chips, '', word, () => search(word));
    }
    const board = add(scroll, 'div', 'hot-board');
    const head = add(board, 'div', 'search-head');
    const title = add(head, 'strong');
    title.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#ff354a" d="M12 1c1 6-6 7-5 12-2-1-2-3-2-4C-1 18 8 24 13 23c8-1 12-10 5-17 0 2 0 4-2 5 1-4-1-8-4-10Z"/><path fill="#ffb148" d="M13 12c0 4-6 5-4 9 2 4 9 1 8-3 0-2-2-4-4-6Z"/></svg>剧情热搜榜';
    const ready = iphoneXhsModelReady();
    if (ready) {
      const refresh = button(head, '', hotLoading ? '更新中…' : hotFailed ? '重新加载' : '换一批', refreshBoard);
      refresh.disabled = hotLoading;
    }
    const { topics, ts } = data.hotBoard;
    const items = topics.length ? topics : iphoneXhsLocalTopics(data);
    const time = ts ? new Date(ts).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
    const message = hotLoading ? '正在根据近期剧情整理热搜…'
      : hotFailed ? '更新失败，' + (topics.length ? '保留上次榜单' : '暂时展示本地话题')
        : topics.length ? 'AI 生成 · ' + time + ' 更新' : '本地话题 · 在设置中连接模型可生成剧情热搜';
    add(board, 'div', 'search-hint', message);
    items.forEach(({ word, badge }, i) => {
      const row = button(board, 'hot-row', '', () => search(word));
      add(row, 'b', '', String(i + 1));
      add(row, 'span', '', word);
      if (badge) add(row, 'i', 'hot-' + badge, badge);
    });
    if (!items.length && !hotLoading) add(board, 'div', 'empty', '暂无话题，可以直接搜索笔记');
  }

  function renderResults(data) {
    const tabs = add(scroll, 'div', 'search-tabs');
    for (const name of ['综合', '最新', '最热']) {
      const tab = button(tabs, '', name, () => {
        order = name;
        render(true);
      });
      tab.setAttribute('aria-pressed', String(name === order));
    }
    const list = iphoneXhsSearchResults(data, query, order);
    const status = add(scroll, 'div', 'search-status');
    status.setAttribute('role', 'status');
    const ready = iphoneXhsModelReady();
    const message = loading ? 'AI 正在寻找相关笔记…' : failed ? '未生成新笔记，已保留已有结果'
      : !ready ? '仅搜索本地笔记 · 可在设置中连接模型' : '共 ' + list.length + ' 篇笔记 · 含 AI 生成内容';
    add(status, 'span', '', message);
    if (ready && !loading) button(status, '', failed ? '重试' : '再搜一批', () => search(query, true));
    if (list.length) {
      const feed = add(scroll, 'div', 'feed');
      iphoneXhsFillFeed(feed, data, list, icons, onOpenNote);
    } else if (!loading) {
      add(scroll, 'div', 'empty', '没有找到相关笔记，换个关键词试试');
    }
  }

  function render(reset = false) {
    const offset = reset ? 0 : scroll.scrollTop;
    scroll.replaceChildren();
    scroll.classList.toggle('is-results', Boolean(query));
    const data = iphoneGetXhsData();
    if (query) renderResults(data);
    else renderBoard(data);
    scroll.scrollTop = offset;
  }

  async function refreshBoard() {
    if (hotLoading || !iphoneXhsModelReady()) return;
    hotLoading = true;
    hotFailed = false;
    render();
    try {
      await iphoneXhsRefreshHotBoard();
    } catch {
      hotFailed = true;
    } finally {
      hotLoading = false;
      if (!query && view.classList.contains('is-open')) render();
    }
  }

  function landing() {
    requestId++;
    query = input.value = '';
    clear.hidden = true;
    loading = false;
    const board = iphoneGetXhsData().hotBoard;
    if (!hotLoading && iphoneXhsModelReady() && (!board.topics.length || board.story !== iphoneXhsStoryKey())) {
      scroll.scrollTop = 0;
      void refreshBoard();
    } else {
      render(true);
    }
  }

  async function search(value, force = false) {
    const word = iphoneXhsSearchWord(value);
    const key = iphoneXhsWordKey(word);
    if (!key || (loading && key === iphoneXhsWordKey(query))) return;
    const id = ++requestId;
    const isCurrent = () => id === requestId && view.isConnected;
    input.blur();
    query = input.value = word;
    clear.hidden = false;
    if (!force) order = '综合';
    const data = iphoneGetXhsData();
    data.searchHistory = iphoneXhsSearchHistory([word, ...data.searchHistory]);
    iphoneSetXhsData(null, data);
    const hash = iphoneHashToHex(key);
    const story = iphoneXhsStoryKey();
    const cached = data.notes.some(n => !n.private && n.searchKey === hash && n.searchStory === story);
    failed = false;
    loading = iphoneXhsModelReady() && (force || !cached);
    render(true);
    if (!loading) return;
    try {
      await iphoneGenerateXhsNotes(screen, word, isCurrent);
    } catch {
      if (isCurrent()) failed = true;
    } finally {
      if (isCurrent()) {
        loading = false;
        render();
      }
    }
  }

  function back() {
    input.blur();
    if (query) return landing();
    view.classList.remove('is-open');
    onClose();
  }

  form.querySelector('[data-back]').addEventListener('click', back);
  input.addEventListener('input', () => {
    clear.hidden = !input.value;
    if (!input.value && query && !composing) landing();
  });
  clear.addEventListener('click', () => {
    landing();
    input.focus();
  });
  input.addEventListener('compositionstart', () => { composing = true; });
  input.addEventListener('compositionend', () => { composing = false; });
  input.addEventListener('keydown', event => {
    event.stopPropagation();
    if (event.key === 'Escape' && !event.isComposing) {
      event.preventDefault();
      back();
    }
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (!composing) void search(input.value);
  });
  view._open = () => {
    view.classList.add('is-open');
    landing();
  };
  view._render = () => render();
  return view;
}
