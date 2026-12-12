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
