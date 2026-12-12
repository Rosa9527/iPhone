// 本地回归测试。使用 test.html 的模拟宿主，拦截所有网络请求，测试数据只存在临时浏览器中。
const path = require('node:path');
const { chromium } = require('playwright');

async function run() {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  try {
    const page = await browser.newPage({ viewport: { width: 393, height: 852 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error));
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin !== 'http://localhost' || !/^\/(test\.html|index\.js|style\.css|assets\/[\w./-]+)$/.test(url.pathname)) {
        return route.abort();
      }
      return route.fulfill({ path: path.join(__dirname, '..', url.pathname) });
    });
    await page.goto('http://localhost/test.html?st=1&seed=1');
    const count = await page.evaluate(async () => {
      let checks = 0;
      function check(ok, label) {
        if (!ok) throw new Error(label);
        checks += 1;
      }
      const ctx = window.__iPhoneMockST;
      const balance = () => iphoneGetWechatWallet().balance;
      const set = iphoneSetWechatBalanceManual;
      const tick = () => new Promise(resolve => setTimeout(resolve, 0));
      async function until(predicate) {
        const limit = Date.now() + 4000;
        while (!predicate()) {
          if (Date.now() >= limit) throw new Error('等待请求或消息超时');
          await tick();
        }
      }
      document.body.style.position = 'fixed';
      openIphoneUi();
      await until(() => !iphoneAnimating);
      const box = document.getElementById(IPHONE_DEVICE_ID).getBoundingClientRect();
      check(box.width > 0 && box.height > 0 && box.left >= 0 && box.top >= 0
        && box.right <= innerWidth && box.bottom <= innerHeight, '窄屏手机完整可见');
      const requests = [];
      window.iphoneRequestChatCompletion = () => new Promise(resolve => requests.push(resolve));

      // 小红书消息只统计收到的互动。旧存档原有的「已读/清空」账本仍可用。
      {
        const own = { id: 'mine', authorId: '__me__', title: '旧帖', likes: 11, collects: 1 };
        const other = { id: 'other', authorId: 'a', authorName: '甲', title: '路人笔记', ts: Date.now() };
        const quiet = { ...own, id: 'private', private: true, reachTs: Date.now(),
          comments: [{ name: '乙', text: '@林小满 私密' }] };
        const inbox = () => iphoneXhsCollectNotifications(iphoneGetXhsData());
        const unread = () => iphoneXhsUnreadTotal(iphoneGetXhsData());
        iphoneSetXhsData(null, {
          netizens: [{ id: 'a', name: '甲' }],
          notes: [quiet, own, { ...other, comments: [
            { name: '乙', text: '路人评论' }, { name: '丙', replyName: '乙', text: '路人对话' },
            { name: '乙', text: '@林小满满 同名前缀' }, { name: '甲', text: '旧回复', replyName: '林小满' },
            { name: '丙', text: '@林小满 旧提及' },
          ] }],
          msgRead: { comments: ['cm-other-甲-旧回复'] },
          msgDeleted: { comments: ['cm-other-丙-@林小满 旧提及'] },
        });
        const app = buildXhsAppScreen();
        document.body.appendChild(app);
        const find = selector => app.querySelector('.iphone-xhs__' + selector);
        const click = selector => find(selector).click();
        check(!unread() && !find('tab-badge') && inbox().comments.length === 1, '兼容旧消息与私密笔记');
        check(inbox().likes.length === 1 && inbox().follows.length === 1 && iphoneXhsFanCount(iphoneGetXhsData()) === 1,
          '旧帖保留已读汇总，私密帖不计粉丝');
        app._openXhsNote(1);
        click('note-like');
        click('note-collect');
        click('author-follow');
        const after = iphoneGetXhsData();
        check(after.following.includes('a') && after.notes.at(-1).likeMine && after.notes.at(-1).collectMine,
          '主动互动照常保存');
        check(!unread() && !find('tab-badge') && inbox().likes.length === 1 && inbox().follows.length === 1,
          '主动互动不通知自己');
        find('note-input').value = '求地址';
        click('note-send');
        await until(() => requests.length);
        check(!unread(), '自己评论不通知');
        requests.shift()('甲 回复 林小满：地址我发给你啦！\n乙：我也在附近\n丙：＠林小满，记得看时间');
        await until(() => unread() === 2);
        check(find('tab-badge').textContent === '2' && inbox().comments.length === 3,
          '只通知明确回复与提及');
        click('note-back');
        click('hdnote');
        check(find('msg-entry:last-child .iphone-xhs__msg-num').textContent === '2', '消息入口计数');
        click('msg-entry:last-child');
        check(!unread() && !find('tab-badge'), '查看评论清除未读');
        click('inbox-list .iphone-xhs__msg-row');
        check(find('noteview').classList.contains('is-open') &&
          Boolean(find('inbox').compareDocumentPosition(find('noteview')) & Node.DOCUMENT_POSITION_FOLLOWING),
          '通知打开对应笔记并置于列表上方');
        click('note-back');
        check(find('inbox').classList.contains('is-open'), '笔记返回原通知列表');
        click('inbox-clear');
        click('inbox-confirm-ok');
        check(!inbox().comments.length && iphoneGetXhsData().notes.at(-1).comments.length === 9,
          '清空消息不删原始评论');
        click('inbox .iphone-xhs__prof-back');
        app._openXhsCompose();
        find('compose-text').value = '我刚发的公开笔记';
        find('compose-text').dispatchEvent(new Event('input'));
        click('compose-pub');
        await until(() => requests.length);
        const post = iphoneGetXhsData().notes.at(-1);
        check(unread() === 2 && inbox().likes[0].text.includes(post.likes + ' 个赞')
          && inbox().follows[0].text.includes(iphoneXhsNoteFans(post) + ' 人通过'), '新帖收到赞藏与关注汇总');
        requests.shift()('甲：这篇笔记写得真好呀\n甲：这篇笔记写得真好啊\n乙 回复 甲：我也觉得');
        await until(() => unread() === 4);
        check(new Set(inbox().comments.map(c => c.id)).size === 2, '同前缀评论独立，网友互相回复不通知');
        click('msg-list .iphone-xhs__msg-row:nth-child(3)');
        check(unread() === 3 && find('noteview').classList.contains('is-open'), '打开单条汇总只减一条未读');
        click('note-back');
        app._openXhsInbox('likes');
        check(unread() === 3, '重复查看不影响其他分类');
        app._openXhsInbox('follows');
        app._openXhsInbox('comments');
        check(!unread() && !find('tab-badge'), '三个入口与底栏同步');
        await iphoneQqFloorSyncChain;
        ctx.chatMetadata = JSON.parse(JSON.stringify(ctx.chatMetadata));
        check(!unread() && inbox().comments.length === 2, '重载存档后已读和清空仍有效');
        const fresh = iphoneGetXhsData();
        fresh.notes.at(-1).comments.push({ name: '丁', id: 'latest', text: '新消息' });
        iphoneSetXhsData(app, fresh);
        check(!unread() && find('inbox-list').textContent.includes('新消息'), '已打开的收件箱接收新消息并标为已读');
        click('inbox .iphone-xhs__prof-back');
        const more = iphoneGetXhsData();
        more.notes.at(-1).comments.push({ name: '丁', id: 'later', text: '后来才到' });
        iphoneSetXhsData(app, more);
        check(unread() === 1 && find('tab-badge').textContent === '1', '收件箱关闭后恢复未读提醒');
        app.remove();
        ctx.chat = [];
      }

      set(20000000000.05);
      const { order } = iphoneTaobaoPurchase(iphoneGetTaobaoData().products[0], 1, null);
      check(balance() === (2000000000005 - Math.round(order.total * 100)) / 100, '大额淘宝付款');
      await iphoneQqFloorSyncChain;
      set(10);
      check(!iphoneChangeWechatBalance(-11).ok && balance() === 10, '拒绝透支');
      check(iphoneChangeWechatBalance(-0.29).balance === 9.71, '精确到分');
      set(1e12);
      check(!iphoneChangeWechatBalance(0.01).ok && balance() === 1e12, '超上限不记账');
      check(iphoneChangeWechatBalance(-0.01).balance === 999999999999.99, '上限减一分');
      iphoneSetWechatBalance(10, '旧理由');
      const change = () => iphoneWechatBuildChangeView(iphoneWechatIcons(), iphoneWechatServiceIcons(), () => {});
      const view = change();
      view.querySelector('.iphone-wx__chg-btn--ghost').click();
      const ok = view.querySelector('[data-tf-ok]');
      const input = view.querySelector('[data-tf-input]');
      input.value = 'abc';
      input.dispatchEvent(new Event('input'));
      check(ok.disabled && balance() === 10, '错误输入不能清零');
      input.value = '';
      input.dispatchEvent(new Event('input'));
      ok.click();
      check(balance() === 0, '空输入确认清零');
      check(change().querySelector('[data-chg-note]').textContent.includes('银行转账')
        && !iphoneGetWechatWallet().assessedAt && !iphoneGetWechatWallet().assessNote, '重开无旧评估');
      iphoneSetWechatBalance(9, '新理由');
      check(!iphoneGetWechatWallet().manual && iphoneGetWechatWallet().assessNote === '新理由', '重新评估');

      for (const [start, reply] of [
        [iphoneAssessWechatWallet, '零钱余额：777'],
        [() => iphoneGenerateTaobaoProducts(null, '甲的茶'), '标题：甲的茶\n价格：5'],
        [() => iphoneGenerateXhsNotes(null), '昵称：甲的朋友\n标题：甲的笔记\n正文：甲的内容'],
      ]) {
        const task = start().then(() => false, error => error.message.includes('聊天文件已切换'));
        await until(() => requests.length);
        ctx.chatMetadata = {};
        ctx.chat = [];
        ctx.eventSource.emit('CHAT_CHANGED');
        set(88);
        requests.shift()(reply);
        check(await task, '切换后拒绝旧请求');
        check(balance() === 88 && !iphoneGetTaobaoData().history.length
          && !iphoneGetXhsData().notes.length, '新聊天不受污染');
      }

      const assessment = iphoneAssessWechatWallet().then(() => false, error => error.message.includes('零钱已变动'));
      await until(() => requests.length);
      set(42);
      requests.shift()('零钱余额：123');
      check(await assessment && balance() === 42, '迟到的评估不覆盖新余额');

      for (const wx of [false, true]) {
        const save = wx ? iphoneSetWechatData : iphoneSetQqData;
        const read = wx ? iphoneGetWechatData : iphoneGetQqData;
        const sync = wx ? iphoneSyncWechatChatFloor : iphoneSyncQqChatFloor;
        const build = wx ? iphoneWechatBuildChatView : iphoneQqBuildChatView;
        const icons = wx ? iphoneWechatIcons() : iphoneQqIcons();
        const prefix = wx ? '.iphone-wxc' : '.iphone-qqc';
        const messages = () => read().friends[0].messages;
        const floor = () => ctx.chat.map(m => m.mes).join('\n');
        const friend = { id: 'a', name: '甲' };
        const open = () => {
          document.querySelector(prefix)?.remove();
          const chat = build(read().friends[0], icons, () => {}, api => api.clearMessages());
          document.body.appendChild(chat);
          return chat;
        };
        const send = (chat, text) => {
          chat.querySelector(prefix + '__input').value = text;
          chat.querySelector(prefix + '__send').click();
        };
        const reset = friends => {
          ctx.chat = [];
          save(null, { friends });
        };
        reset([{ ...friend, floorSynced: 200, messages: Array.from({ length: 200 }, () => ({ content: '旧' })) }]);
        send(open(), '第201条');
        await until(() => requests.length);
        requests.shift()('甲：「第202条」');
        await until(() => messages().at(-1).content === '第202条');
        await iphoneQqFloorSyncChain;
        check(messages().length === 200 && floor().includes('第201条') && floor().includes('第202条')
          && !floor().includes('旧'), prefix + ' 滑动窗口');

        reset([friend]);
        send(open(), '第一句');
        await until(() => requests.length);
        const next = open();
        send(next, '第二句');
        await until(() => requests.length === 2);
        requests.pop()('甲：「先回」');
        await until(() => messages().length === 3);
        requests.shift()('甲：「迟回」');
        await until(() => messages().length === 4);
        await iphoneQqFloorSyncChain;
        for (const line of ['第一句', '第二句', '先回', '迟回']) {
          check(next.textContent.includes(line) && floor().split(line).length === 2, prefix + ' 乱序回复 ' + line);
        }

        reset([friend]);
        const originalSave = ctx.saveChat;
        let release;
        ctx.saveChat = () => new Promise(resolve => { release = resolve; });
        send(open(), '慢保存');
        await until(() => requests.length && release);
        ctx.saveChat = originalSave;
        requests.shift()('甲：「好」');
        await until(() => messages().length === 2);
        release();
        await iphoneQqFloorSyncChain;
        check(floor().split('慢保存').length === 2 && floor().includes('好'), prefix + ' 慢保存不重复');

        reset([friend]);
        send(open(), '清空前');
        await until(() => requests.length);
        open().querySelector(prefix + '__menu').click();
        requests.shift()('甲：「清空前的回复」');
        await tick();
        await iphoneQqFloorSyncChain;
        check(!messages().length && !floor().includes('清空前的回复'), prefix + ' 清空后丢弃旧回复');

        reset([{ ...friend, messages: [{ content: '甲存档' }] }]);
        const pending = sync(friend.id);
        ctx.chatMetadata = {};
        ctx.eventSource.emit('CHAT_CHANGED');
        reset([{ ...friend, messages: [{ content: '乙存档' }] }]);
        await pending;
        check(!ctx.chat.length && !read().friends[0].floorSynced, prefix + ' 旧队列不写入新存档');

        for (const names of [['小林🌟', '小林🍀'], ['同名', '同名']]) {
          reset(names.map((name, i) => ({ name, id: 'f' + i, messages: [{ content: '记录' + i }] })));
          await sync('f0');
          await sync('f1');
          const parts = iphoneFloorParseInner(iphoneExtractMessageFloorInner(floor()));
          check(parts.length === 2 && parts[0].tag !== parts[1].tag
            && parts.every((part, i) => part.lines.length === 1 && part.lines[0].includes('记录' + i)), prefix + ' 标签冲突');
        }

        if (wx) {
          reset([friend]);
          set(10);
          const chat = open();
          send(chat, '[转账]500');
          const submit = chat.querySelector('.iphone-wxc__paysubmit');
          submit.click();
          check(balance() === 10 && !messages().length && !requests.length, '手输转账不能透支');
          chat.querySelector('.iphone-wxc__payback').click();
          send(chat, '[转账]0.29 说明');
          check(balance() === 10 && !messages().length, '确认前不扣款');
          chat.querySelector('.iphone-wxc__paysubmit').click();
          await until(() => requests.length);
          requests.shift()('甲：「[收款]0.29」');
          await until(() => messages().length === 2);
          check(balance() === 9.71 && messages()[0].pay.status === 'done' && messages()[0].content.includes('说明'), '转账只扣一次');
        }
      }
      return checks;
    });
    if (errors.length) throw errors[0];
    console.log('回归检查通过', count);
  } finally {
    await browser.close();
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
