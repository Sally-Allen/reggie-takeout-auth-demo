/* 瑞吉外卖 · 注册登录教学演示台
 * 零依赖：所有按钮都真实请求 http://localhost:8090
 * 后端已开启全局跨域，所以本文件用 file:// 直接打开也能跑。
 *
 * 2026-12-07：配合 README 练习 1、2 做了适配
 *   - 验证码变成真随机且不再从 /user/sendCode 返回
 *   - 演示台默认通过「教学辅助接口」自动取码；关闭时降级成手动填码
 *   - 教学实验室的 17 条用例改用动态验证码
 */
(() => {
  'use strict';

  const BASE = 'http://localhost:8090';
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));

  const store = {
    admin: () => localStorage.getItem('admin_token') || '',
    user: () => localStorage.getItem('user_token') || '',
    setAdmin: (t) => localStorage.setItem('admin_token', t),
    setUser: (t) => localStorage.setItem('user_token', t),
    clearAdmin: () => localStorage.removeItem('admin_token'),
    clearUser: () => localStorage.removeItem('user_token')
  };

  /* 每个接口对应源码里的哪一段 —— 会显示在右侧观察窗 */
  const API_MAP = {
    'POST /admin/login': {
      file: 'controller/AdminAuthController.java → service/EmployeeService.java',
      note: '登录五道关卡（练习 2 在最前面加了「失败次数」）：⓪ 是否被锁 ① 查账号 ② BCrypt 比对密码 ③ status 是否启用 ④ 成功清零并签发令牌。① 和 ② 报错文案刻意一致，防「账号枚举」。'
    },
    'GET /admin/info': {
      file: 'interceptor/AdminTokenInterceptor.java → common/BaseContext.java',
      note: '拦截器用管理端密钥验签，通过后把 id 写进 ThreadLocal；Controller 再从 BaseContext 取当前登录人，请求结束由 afterCompletion 清理。'
    },
    'POST /admin/logout': {
      file: 'controller/AdminAuthController.java · logout()',
      note: '方法体是空的。JWT 无状态，服务端不保存会话，退出只是前端删掉 localStorage 里的令牌，令牌在 7 天内依然有效。'
    },
    'PUT /admin/password': {
      file: 'service/EmployeeService.java · changePassword()',
      note: '先验原密码，再校验新密码长度，最后用 BCrypt 重新加密。当前登录人 id 从 ThreadLocal 取，绝不让前端传 id。'
    },
    'POST /admin/employee': {
      file: 'controller/EmployeeController.java → service/EmployeeService.java · save()',
      note: '管理端的「注册」：应用层查重 → BCrypt 加密明文密码 → 数据库唯一索引兜底并发插入。必须由已登录管理员操作。'
    },
    'GET /admin/employee/{id}': {
      file: 'controller/EmployeeController.java · getById() → mapper/EmployeeMapper.xml',
      note: 'TASK 02 补的接口。@GetMapping("/employee/{id}") + @PathVariable 把路径里的编号绑到参数上，SQL 是 select * from employee where id = #{id}。Service 返回前抹掉密码哈希；查不到时返回 code=200 + data=null（而不是 500），不带令牌则被拦截器挡成 401。'
    },
    'POST /user/sendCode': {
      file: 'service/UserAuthService.java · sendCode()  ← 练习 1',
      note: '用正则校验手机号后，SecureRandom 生成 6 位真随机码，存进服务端 ConcurrentHashMap（5 分钟过期），只打印到控制台。方法返回 void，响应里不再含验证码 —— 从类型上堵死泄露。'
    },
    'POST /user/login': {
      file: 'service/UserAuthService.java · login()  ← 练习 1',
      note: '登录与注册合并。验证码从服务端记录里取出来比对（不再是配置文件里的固定值）→ 按手机号查人 → 查不到就插入（isNewUser=true）→ 签发用户端令牌。'
    },
    'GET /user/info': {
      file: 'interceptor/UserTokenInterceptor.java → controller/UserAuthController.java',
      note: '不在 excludePathPatterns 白名单里，必须带用户端令牌。管理端令牌用 user-secret 验不过，这就是双密钥隔离。'
    },
    'GET /demo/sms-code': {
      file: 'controller/TeachingController.java  ⚠️ 仅教学，生产必须删除',
      note: '练习 1 之后验证码不再返回给前端，这个接口是为了让本机演示台仍能自动填码而开的教学后门，由 takeout.teaching-helper 开关控制。只要它开着，任何人都能查到别人的验证码 —— 这正是练习 1 要你亲手堵上的漏洞。'
    }
  };

  const describe = (method, path) => {
    const key = method + ' ' + path.split('?')[0];
    // 带路径参数的接口：把 /admin/employee/3 归一到 {id} 模板再查表
    if (/^GET \/admin\/employee\/\d+$/.test(key)) return API_MAP['GET /admin/employee/{id}'];
    return API_MAP[key] || { file: '—', note: '这个接口没有额外的源码说明。' };
  };

  /* ---------- 小工具 ---------- */
  let toastTimer = null;
  function toast(msg, type = '') {
    const el = $('#toast');
    el.textContent = msg;
    el.className = 'toast show ' + type;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.className = 'toast ' + type; }, 3200);
  }

  function copyText(text) {
    if (!text) { toast('没有可复制的内容', 'error'); return; }
    const fallback = () => {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); toast('已复制到剪贴板', 'success'); }
      catch (e) { toast('复制失败，请手动选中', 'error'); }
      document.body.removeChild(ta);
    };
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(() => toast('已复制到剪贴板', 'success')).catch(fallback);
    } else fallback();
  }

  let phoneSeq = 0;
  function freshPhone() {
    phoneSeq += 1;
    const tail = String(Date.now()).slice(-8) + String(phoneSeq);
    return '1' + (3 + (phoneSeq % 7)) + tail.slice(-9).padStart(9, '0');
  }
  const freshUsername = () => 'lab' + String(Date.now()).slice(-8) + phoneSeq;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  /* JSON 语法着色（先按片段转义，安全） */
  function jsonHtml(value) {
    const text = JSON.stringify(value, null, 2) ?? 'null';
    const re = /("(?:\\.|[^"\\])*")|(-?\b\d+(?:\.\d+)?\b)|(\btrue\b|\bfalse\b|\bnull\b)/g;
    let out = '', last = 0, m;
    while ((m = re.exec(text)) !== null) {
      out += esc(text.slice(last, m.index));
      if (m[1]) {
        const isKey = /^\s*:/.test(text.slice(m.index + m[1].length));
        out += '<span class="' + (isKey ? 'k' : 's') + '">' + esc(m[1]) + '</span>';
      } else if (m[2]) out += '<span class="n">' + esc(m[2]) + '</span>';
      else out += '<span class="b">' + esc(m[3]) + '</span>';
      last = re.lastIndex;
    }
    return out + esc(text.slice(last));
  }

  const shortToken = (t) => t ? t.slice(0, 14) + '…' + t.slice(-8) : '';

  function codeKind(res, err) {
    if (err) return { kind: 'bad', tag: '网络异常' };
    if (res && res.code === 200) return { kind: 'ok', tag: '成功 code=200' };
    if (res && res.code === 401) return { kind: 'bad', tag: '未登录 401' };
    if (res && res.code >= 500) return { kind: 'bad', tag: '服务端异常 ' + res.code };
    if (res && res.code >= 400) return { kind: 'warn', tag: '业务失败 code=' + res.code };
    return { kind: 'bad', tag: '未知响应' };
  }

  /* ---------- 观察窗 ---------- */
  let lastResponse = '';

  function renderRequest(method, path, headers, body) {
    const shownHeaders = { ...headers };
    if (shownHeaders.token) shownHeaders.token = shortToken(shownHeaders.token);
    $('#reqBox').innerHTML =
      '<div class="req-line"><span class="verb">' + esc(method) + '</span> ' + esc(BASE + path) + '</div>' +
      '<div class="code-block">' + jsonHtml({ headers: shownHeaders, body: body === undefined ? null : body }) + '</div>';
  }

  function renderResponse(res, err, ms) {
    const k = codeKind(res, err);
    $('#resTime').textContent = ms + ' ms';
    lastResponse = err ? String(err.message || err) : JSON.stringify(res, null, 2);
    let html = '<div class="res-head"><span class="res-badge ' + k.kind + '">' + esc(k.tag) + '</span></div>';
    if (err) {
      html += '<div class="res-msg">连不上后端。请确认 AuthApplication 已启动，且端口是 8090。</div>';
    } else {
      html += '<div class="res-msg">' + esc(res.msg || '（无 msg）') + '</div>';
      if (res.data !== undefined && res.data !== null) {
        html += '<pre class="code-block">' + jsonHtml(res.data) + '</pre>';
      }
    }
    $('#resBox').innerHTML = html;
  }

  function renderSource(meta) {
    $('#srcBox').innerHTML =
      '<div class="src-file">' + esc(meta.file) + '</div>' +
      '<div class="src-note">' + esc(meta.note) + '</div>';
  }

  function pushLog(label, method, path, res, err) {
    const k = codeKind(res, err);
    const list = $('#logList');
    if ($('.empty-log', list)) list.innerHTML = '';
    const li = document.createElement('li');
    li.innerHTML =
      '<span class="log-dot ' + (k.kind === 'ok' ? '' : k.kind === 'warn' ? 'warn' : 'bad') + '"></span>' +
      '<span class="log-path">' + esc(label || (method + ' ' + path)) + '</span>' +
      '<span class="log-code">' + (err ? 'ERR' : 'code=' + (res && res.code != null ? res.code : '?')) + '</span>';
    list.prepend(li);
    while (list.children.length > 8) list.removeChild(list.lastChild);
  }

  /* ---------- 发请求 ---------- */
  function resolveToken(spec, path) {
    if (spec === null) return '';
    if (spec === 'admin') return store.admin();
    if (spec === 'user') return store.user();
    if (typeof spec === 'string' && spec) return spec;
    return path.startsWith('/admin') ? store.admin() : store.user();
  }

  async function call({ label, method, path, body, token, quiet = false } = {}) {
    const headers = {};
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const t = resolveToken(token, path);
    if (t) headers.token = t;

    const meta = describe(method, path);
    if (!quiet) {
      renderRequest(method, path, headers, body);
      renderSource(meta);
    }

    const started = performance.now();
    let res = null, err = null;
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 10000);
      const r = await fetch(BASE + path, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: ctrl.signal
      });
      clearTimeout(timer);
      res = await r.json();
    } catch (e) {
      err = e;
    }
    const ms = Math.round(performance.now() - started);

    if (!quiet) {
      renderResponse(res, err, ms);
      pushLog(label, method, path, res, err);
    }
    if (err) toast('连不上后端，请确认服务已在 8090 端口启动', 'error');
    return { res, err, ms };
  }

  /* ---------- 练习 1：验证码不再从 sendCode 返回 ----------
   * 后端把真随机验证码打印到控制台。本机演示台默认开启教学辅助接口
   * /demo/sms-code 自动取码；把 takeout.teaching-helper 设为 false 之后
   * 这里返回空串，页面会提示去服务端控制台手动抄码 —— 纯严格状态。
   */
  async function fetchSmsCode(phone) {
    const r = await call({
      label: '教学辅助：读取当前验证码', method: 'GET',
      path: '/demo/sms-code?phone=' + encodeURIComponent(phone), token: null, quiet: true
    });
    const code = r.res && r.res.code === 200 && r.res.data && r.res.data.code;
    return code || '';
  }

  /** 发一条新验证码，并尽量把码取回来（取不到就返回空串） */
  async function issueCode(phone) {
    const r = await call({
      label: '发送验证码', method: 'POST',
      path: '/user/sendCode?phone=' + encodeURIComponent(phone), token: null, quiet: true
    });
    if (!r.res || r.res.code !== 200) return '';
    return await fetchSmsCode(phone);
  }

  /** 实验室开跑前探测一次，严格模式下给出明确提示而不是一堆红叉 */
  async function probeHelper() {
    const phone = freshPhone();
    const r = await call({
      label: '发送验证码（探测教学辅助）', method: 'POST',
      path: '/user/sendCode?phone=' + encodeURIComponent(phone), token: null, quiet: true
    });
    if (!r.res || r.res.code !== 200) return false;
    return !!(await fetchSmsCode(phone));
  }

  /* ---------- 行内结果 ---------- */
  function inline(id, kind, tag, msg, data) {
    const el = document.getElementById(id);
    if (!el) return;
    let kv = '';
    if (data && typeof data === 'object') {
      const entries = Object.entries(data).filter(([, v]) => v !== null && typeof v !== 'object' && v !== '');
      if (entries.length) {
        kv = '<div class="result-kv">' + entries.map(([k, v]) =>
          '<div>' + esc(k) + ' · <b>' + esc(String(v).length > 42 ? String(v).slice(0, 42) + '…' : String(v)) + '</b></div>'
        ).join('') + '</div>';
      }
    }
    el.innerHTML = '<div class="result-line ' + kind + '"><span class="result-tag">' + esc(tag) +
      '</span><div><div>' + esc(msg) + '</div>' + kv + '</div></div>';
  }

  function showInline(id, result, extra) {
    const { res, err } = result;
    const k = codeKind(res, err);
    if (err) { inline(id, 'bad', '网络异常', '连不上后端，请先启动 AuthApplication（8090）。'); return; }
    const data = res.data && typeof res.data === 'object' ? { ...res.data } : null;
    if (data && data.token) data.token = shortToken(data.token);
    inline(id, k.kind, k.tag, (extra ? extra + '　' : '') + (res.msg || ''), data);
  }

  /* ---------- 状态与令牌 ---------- */
  function setStatus(state, text) {
    $('#statusPill').className = 'status-pill ' + state;
    $('#statusText').textContent = text;
  }

  function refreshTokens() {
    [['admin', store.admin(), 'adminTokenState', 'adminTokenPreview'],
     ['user', store.user(), 'userTokenState', 'userTokenPreview']].forEach(([kind, t, stateId, previewId]) => {
      const st = document.getElementById(stateId);
      st.textContent = t ? '已登录' : '未登录';
      st.className = 'token-state' + (t ? ' has' : '');
      document.getElementById(previewId).textContent = t ? shortToken(t) : '—';
    });
  }

  async function checkHealth(quiet = false) {
    setStatus('waiting', '正在检测后端…');
    const { res, err } = await call({
      label: '检测后端连通性', method: 'POST',
      path: '/user/sendCode?phone=13800000000', token: null, quiet: true
    });
    const online = !err && res && res.code === 200;
    setStatus(online ? 'online' : 'offline', online ? '后端已连接' : '后端未启动');
    refreshTokens();
    if (!quiet) toast(online ? '后端连接正常' : '后端没响应，请先运行 AuthApplication', online ? 'success' : 'error');
    return online;
  }

  async function ensureAdminToken() {
    if (store.admin()) return store.admin();
    const { res } = await call({
      label: '自动登录管理端', method: 'POST', path: '/admin/login',
      body: { username: 'admin', password: '123456' }, token: null
    });
    if (res && res.code === 200 && res.data && res.data.token) {
      store.setAdmin(res.data.token); refreshTokens();
      return res.data.token;
    }
    toast('管理端自动登录失败，请先在「管理端」手动登录一次', 'error');
    return '';
  }

  async function ensureUserToken() {
    if (store.user()) return store.user();
    const phone = freshPhone();
    const code = await issueCode(phone);
    if (!code) {
      toast('验证码不再返回给前端（练习 1）。请到服务端控制台查看 6 位验证码，在「用户端」手动登录一次。', 'error');
      return '';
    }
    const { res } = await call({
      label: '准备用户端令牌', method: 'POST', path: '/user/login',
      body: { phone, code }, token: null, quiet: true
    });
    if (res && res.code === 200 && res.data && res.data.token) {
      store.setUser(res.data.token); refreshTokens();
      return res.data.token;
    }
    toast('用户端令牌准备失败', 'error');
    return '';
  }

  /* ---------- 视图切换 ---------- */
  function switchView(name) {
    $$('.nav-item').forEach((b) => b.classList.toggle('active', b.dataset.view === name));
    $$('.view').forEach((v) => v.classList.toggle('active', v.id === 'view-' + name));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /* ================= 教学实验室 17 条用例 ================= */
  const CASES = [
    { no: 1, group: '管理端登录 · 四道关卡', name: '账号密码正确', expect: 'code=200 登录成功，返回 token',
      run: async (c) => {
        const { res } = await call({ label: '用例1 管理端登录-正确', method: 'POST', path: '/admin/login', body: { username: 'admin', password: '123456' }, token: null });
        if (res && res.code === 200 && res.data && res.data.token) { c.adminToken = res.data.token; store.setAdmin(c.adminToken); refreshTokens(); }
        return { pass: res && res.code === 200 && res.msg === '登录成功' && !!(res.data && res.data.token), actual: 'code=' + (res && res.code) + ' · ' + (res ? res.msg : '无响应') };
      } },
    { no: 2, group: '管理端登录 · 四道关卡', name: '密码错误', expect: 'code=4001 账号或密码错误',
      run: async (c) => {
        const { res } = await call({ label: '用例2 管理端登录-密码错误', method: 'POST', path: '/admin/login', body: { username: 'admin', password: 'wrong' }, token: null });
        c.case2Msg = res && res.msg;
        return { pass: res && res.code === 4001 && res.msg === '账号或密码错误', actual: 'code=' + (res && res.code) + ' · ' + (res ? res.msg : '无响应') };
      } },
    { no: 3, group: '管理端登录 · 四道关卡', name: '账号不存在（防枚举）', expect: 'code=4001，文案与第 2 条完全一致',
      run: async (c) => {
        const { res } = await call({ label: '用例3 管理端登录-账号不存在', method: 'POST', path: '/admin/login', body: { username: 'notexist', password: '123456' }, token: null });
        return { pass: res && res.code === 4001 && res.msg === '账号或密码错误' && res.msg === c.case2Msg, actual: 'code=' + (res && res.code) + ' · ' + (res ? res.msg : '无响应') };
      } },
    { no: 4, group: '管理端登录 · 四道关卡', name: '账号被停用', expect: 'code=4002 该账号已被禁用，请联系管理员',
      run: async () => {
        const { res } = await call({ label: '用例4 管理端登录-账号停用', method: 'POST', path: '/admin/login', body: { username: 'disabled', password: '123456' }, token: null });
        return { pass: res && res.code === 4002 && res.msg === '该账号已被禁用，请联系管理员', actual: 'code=' + (res && res.code) + ' · ' + (res ? res.msg : '无响应') };
      } },
    { no: 5, group: '令牌校验与双密钥隔离', name: '带令牌查当前登录人', expect: 'code=200，username = admin',
      run: async (c) => {
        const { res } = await call({ label: '用例5 查当前登录人-带令牌', method: 'GET', path: '/admin/info', token: c.adminToken || null });
        return { pass: res && res.code === 200 && res.data && res.data.username === 'admin', actual: 'code=' + (res && res.code) + ' · ' + (res ? res.msg : '无响应') + (res && res.data ? ' · ' + res.data.username : '') };
      } },
    { no: 6, group: '令牌校验与双密钥隔离', name: '不带令牌', expect: 'code=401 登录已失效（HTTP 仍是 200）',
      run: async () => {
        const { res } = await call({ label: '用例6 查当前登录人-无令牌', method: 'GET', path: '/admin/info', token: null });
        return { pass: res && res.code === 401, actual: 'code=' + (res && res.code) + ' · ' + (res ? res.msg : '无响应') };
      } },
    { no: 7, group: '令牌校验与双密钥隔离', name: '用户令牌冒充管理端', expect: 'code=401（admin-secret 验不过）',
      run: async (c) => {
        const { res } = await call({ label: '用例7 用户令牌冒充管理端', method: 'GET', path: '/admin/info', token: c.userToken || null });
        return { pass: res && res.code === 401, actual: 'code=' + (res && res.code) + ' · ' + (res ? res.msg : '无响应') };
      } },
    { no: 8, group: '管理端注册与修改密码', name: '新增管理端账号', expect: 'code=200 账号创建成功',
      run: async (c) => {
        const { res } = await call({ label: '用例8 新增管理端账号', method: 'POST', path: '/admin/employee', token: c.adminToken || null,
          body: { username: c.username, password: '123456', name: '实验室账号', phone: freshPhone(), role: 'EMPLOYEE' } });
        return { pass: res && res.code === 200 && /创建成功/.test(res.msg || ''), actual: 'code=' + (res && res.code) + ' · ' + (res ? res.msg : '无响应') };
      } },
    { no: 9, group: '管理端注册与修改密码', name: '重复新增同名账号', expect: 'code=4003 账号已存在，请更换',
      run: async (c) => {
        const { res } = await call({ label: '用例9 重复新增同名账号', method: 'POST', path: '/admin/employee', token: c.adminToken || null,
          body: { username: c.username, password: '123456', name: '实验室账号2', phone: freshPhone() } });
        return { pass: res && res.code === 4003 && res.msg === '账号已存在，请更换', actual: 'code=' + (res && res.code) + ' · ' + (res ? res.msg : '无响应') };
      } },
    { no: 10, group: '管理端注册与修改密码', name: '改密码-原密码错误', expect: 'code=4004 原密码不正确',
      run: async (c) => {
        const { res } = await call({ label: '用例10 改密码-原密码错误', method: 'PUT', path: '/admin/password', token: c.adminToken || null,
          body: { oldPassword: 'wrong', newPassword: '654321' } });
        return { pass: res && res.code === 4004 && res.msg === '原密码不正确', actual: 'code=' + (res && res.code) + ' · ' + (res ? res.msg : '无响应') };
      } },
    { no: 11, group: '用户端验证码与登录 / 注册', name: '发验证码', expect: 'code=200，响应不再含验证码（练习 1）',
      run: async (c) => {
        const { res } = await call({ label: '用例11 用户端发验证码', method: 'POST', path: '/user/sendCode?phone=' + c.phone, token: null });
        const code = await fetchSmsCode(c.phone);
        c.code = code;
        const noLeak = !(res && res.data && res.data.code);
        return { pass: res && res.code === 200 && noLeak && !!code, actual: 'code=' + (res && res.code) + ' · ' + (res ? res.msg : '无响应') + (code ? ' · 取到随机码 ' + code : ' · 未取到码') };
      } },
    { no: 12, group: '用户端验证码与登录 / 注册', name: '手机号格式错误', expect: 'code=400 手机号格式不正确',
      run: async () => {
        const { res } = await call({ label: '用例12 验证码-手机号格式错误', method: 'POST', path: '/user/sendCode?phone=12345', token: null });
        return { pass: res && res.code === 400 && res.msg === '手机号格式不正确', actual: 'code=' + (res && res.code) + ' · ' + (res ? res.msg : '无响应') };
      } },
    { no: 13, group: '用户端验证码与登录 / 注册', name: '首次登录（自动注册）', expect: 'code=200 欢迎新用户，isNewUser=true',
      run: async (c) => {
        const { res } = await call({ label: '用例13 用户端登录-首次自动注册', method: 'POST', path: '/user/login', body: { phone: c.phone, code: c.code }, token: null });
        const d = res && res.data || {};
        const isNew = d.isNewUser === true || d.newUser === true;
        return { pass: res && res.code === 200 && res.msg === '欢迎新用户，已自动注册' && isNew, actual: 'code=' + (res && res.code) + ' · ' + (res ? res.msg : '无响应') + ' · isNewUser=' + isNew };
      } },
    { no: 14, group: '用户端验证码与登录 / 注册', name: '第二次登录', expect: 'code=200 登录成功，isNewUser=false',
      run: async (c) => {
        const { res } = await call({ label: '用例14 用户端登录-第二次', method: 'POST', path: '/user/login', body: { phone: c.phone, code: c.code }, token: null });
        const d = res && res.data || {};
        const isNew = d.isNewUser === true || d.newUser === true;
        return { pass: res && res.code === 200 && res.msg === '登录成功' && !isNew, actual: 'code=' + (res && res.code) + ' · ' + (res ? res.msg : '无响应') + ' · isNewUser=' + isNew };
      } },
    { no: 15, group: '用户端验证码与登录 / 注册', name: '验证码错误', expect: 'code=4005 验证码不正确',
      run: async (c) => {
        const { res } = await call({ label: '用例15 用户端登录-验证码错误', method: 'POST', path: '/user/login', body: { phone: c.phone, code: '000000' }, token: null });
        return { pass: res && res.code === 4005 && res.msg === '验证码不正确', actual: 'code=' + (res && res.code) + ' · ' + (res ? res.msg : '无响应') };
      } },
    { no: 16, group: '最后的隔离验证', name: '带用户令牌查资料', expect: 'code=200，phone = 预备手机号',
      run: async (c) => {
        const { res } = await call({ label: '用例16 查当前用户-带用户令牌', method: 'GET', path: '/user/info', token: c.userToken || null });
        return { pass: res && res.code === 200 && res.data && res.data.phone === c.phone2, actual: 'code=' + (res && res.code) + ' · ' + (res ? res.msg : '无响应') + (res && res.data ? ' · ' + res.data.phone : '') };
      } },
    { no: 17, group: '最后的隔离验证', name: '管理端令牌冒充用户端', expect: 'code=401（user-secret 验不过）',
      run: async (c) => {
        const { res } = await call({ label: '用例17 管理端令牌冒充用户端', method: 'GET', path: '/user/info', token: c.adminToken || null });
        return { pass: res && res.code === 401, actual: 'code=' + (res && res.code) + ' · ' + (res ? res.msg : '无响应') };
      } }
  ];

  let rowEls = [];
  function renderLabRows() {
    let html = '', lastGroup = '';
    CASES.forEach((c) => {
      if (c.group !== lastGroup) { html += '<div class="lab-group">' + esc(c.group) + '</div>'; lastGroup = c.group; }
      html += '<div class="lab-row" data-no="' + c.no + '">' +
        '<span class="lab-no">' + String(c.no).padStart(2, '0') + '</span>' +
        '<span class="lab-name">' + esc(c.name) + '</span>' +
        '<span class="lab-expect">' + esc(c.expect) + '</span>' +
        '<span class="lab-actual">等待运行</span>' +
        '<span class="lab-status wait">等待</span></div>';
    });
    $('#labList').innerHTML = html;
    rowEls = $$('.lab-row', $('#labList'));
    $('#labSummary').className = 'lab-summary';
    $('#labSummary').textContent = '尚未运行';
  }

  function setRow(i, state, statusText, actualText) {
    const row = rowEls[i];
    if (!row) return;
    row.className = 'lab-row ' + state;
    const st = $('.lab-status', row);
    st.className = 'lab-status ' + (state === 'run' ? 'run' : state === 'pass' ? 'ok' : state === 'fail' ? 'no' : 'wait');
    st.textContent = statusText;
    if (actualText != null) $('.lab-actual', row).textContent = actualText;
  }

  let labRunning = false;
  async function runLab() {
    if (labRunning) return;
    labRunning = true;
    const btn = $('#btnRunAll');
    btn.disabled = true; btn.textContent = '正在运行…';
    renderLabRows();

    // 练习 1 之后验证码不再返回给前端：先确认教学辅助通道是否开着
    const helper = await probeHelper();
    if (!helper) {
      $('#labSummary').className = 'lab-summary fail';
      $('#labSummary').textContent = '教学辅助未启用：练习 1 已把验证码从响应里拿掉。到「用户端」看控制台手动填码即可体验；想一键跑完 17 条，把 application.yml 的 takeout.teaching-helper 设为 true 并重启服务。';
      btn.disabled = false; btn.textContent = '运行全部 17 条'; labRunning = false;
      toast('教学辅助未启用，无法自动取验证码', 'error');
      return;
    }

    const c = { phone: freshPhone(), phone2: freshPhone(), username: freshUsername(), adminToken: '', userToken: '', case2Msg: '', code: '' };
    // 第 7、16 条需要用户端令牌：用另一个全新手机号先准备一把
    const code2 = await issueCode(c.phone2);
    const p2 = await call({ label: '准备用户端令牌', method: 'POST', path: '/user/login', body: { phone: c.phone2, code: code2 }, token: null, quiet: true });
    c.userToken = (code2 && p2.res && p2.res.data && p2.res.data.token) || '';

    const started = performance.now();
    let passed = 0;
    for (let i = 0; i < CASES.length; i++) {
      setRow(i, 'run', '运行中', '请求中…');
      let outcome;
      try { outcome = await CASES[i].run(c); }
      catch (e) { outcome = { pass: false, actual: '异常：' + e.message }; }
      if (outcome.pass) passed += 1;
      setRow(i, outcome.pass ? 'pass' : 'fail', outcome.pass ? '通过' : '未通过', outcome.actual);
      await sleep(80);
    }
    const secs = ((performance.now() - started) / 1000).toFixed(1);
    const sum = $('#labSummary');
    sum.textContent = passed + ' / ' + CASES.length + ' 通过 · 耗时 ' + secs + 's' +
      (passed === CASES.length ? '　全部符合教材预期' : '　未通过的条目请看右侧观察窗');
    sum.className = 'lab-summary ' + (passed === CASES.length ? 'done' : 'fail');
    btn.disabled = false; btn.textContent = '运行全部 17 条';
    labRunning = false;
    refreshTokens();
    toast(passed === CASES.length ? '17 条用例全部通过' : passed + ' / 17 条通过', passed === CASES.length ? 'success' : 'error');
  }

  /* ================= 事件绑定 ================= */
  function bind() {
    $$('.nav-item').forEach((b) => b.addEventListener('click', () => switchView(b.dataset.view)));
    $('#btnCheck').addEventListener('click', () => checkHealth());
    $('#btnGoUser').addEventListener('click', () => switchView('user'));
    $('#btnGoLab').addEventListener('click', () => switchView('lab'));

    $$('[data-copy]').forEach((b) => b.addEventListener('click', () => {
      const t = b.dataset.copy === 'admin' ? store.admin() : store.user();
      copyText(t);
    }));
    $$('[data-clear]').forEach((b) => b.addEventListener('click', () => {
      if (b.dataset.clear === 'admin') store.clearAdmin(); else store.clearUser();
      refreshTokens(); toast('已清除令牌', 'success');
    }));

    $('#btnClearLog').addEventListener('click', () => {
      $('#reqBox').className = 'empty-box'; $('#reqBox').textContent = '还没有发起请求';
      $('#resBox').className = 'empty-box'; $('#resBox').textContent = '—';
      $('#srcBox').className = 'empty-box'; $('#srcBox').textContent = '发一个请求看看';
      $('#resTime').textContent = '';
      $('#logList').innerHTML = '<li class="empty-log">—</li>';
      lastResponse = '';
    });
    $('#btnCopyRes').addEventListener('click', () => copyText(lastResponse));

    /* --- 用户端 --- */
    $('#btnNewPhone').addEventListener('click', () => {
      $('#uPhone').value = freshPhone();
      $('#uCode').value = '';
      $('#userLoginResult').innerHTML = '';
      toast('换了一个新手机号，这次登录会自动注册', 'success');
    });
    $('#btnSendCode').addEventListener('click', async () => {
      const phone = $('#uPhone').value.trim();
      const r = await call({ label: '用户端发验证码', method: 'POST', path: '/user/sendCode?phone=' + encodeURIComponent(phone), token: null });
      showInline('userLoginResult', r);
      if (!r.res || r.res.code !== 200) return;
      const code = await fetchSmsCode(phone);
      if (code) {
        $('#uCode').value = code;
        toast('已取到真随机验证码：' + code, 'success');
      } else {
        $('#uCode').value = '';
        $('#uCode').focus();
        inline('userLoginResult', 'warn', '手动模式',
          '验证码不再返回给前端（练习 1）。请到 IDEA 运行窗口 / run.bat 命令行窗口查看刚打印的 6 位验证码，手动填进上方输入框。');
      }
    });
    $('#btnUserLogin').addEventListener('click', async () => {
      const body = { phone: $('#uPhone').value.trim(), code: $('#uCode').value.trim() };
      const r = await call({ label: '用户端登录 / 注册', method: 'POST', path: '/user/login', body, token: null });
      if (r.res && r.res.code === 200 && r.res.data && r.res.data.token) {
        store.setUser(r.res.data.token); refreshTokens();
      }
      const d = r.res && r.res.data || {};
      const isNew = d.isNewUser === true || d.newUser === true;
      showInline('userLoginResult', r, isNew ? '首次登录 → 自动注册' : (r.res && r.res.code === 200 ? '老用户 → 直接登录' : ''));
    });
    $('#btnUserInfo').addEventListener('click', async () => {
      await ensureUserToken();
      const r = await call({ label: '查当前用户-带用户令牌', method: 'GET', path: '/user/info', token: 'user' });
      showInline('userInfoResult', r);
    });
    $('#btnUserInfoNoToken').addEventListener('click', async () => {
      const r = await call({ label: '查当前用户-不带令牌', method: 'GET', path: '/user/info', token: null });
      showInline('userInfoResult', r, '去掉 token 请求头后：');
    });
    $('#btnUserInfoAdminToken').addEventListener('click', async () => {
      const t = await ensureAdminToken();
      const r = await call({ label: '查当前用户-用管理端令牌冒充', method: 'GET', path: '/user/info', token: t || null });
      showInline('userInfoResult', r, '双密钥隔离：');
    });
    $('#btnUserLogout').addEventListener('click', () => {
      store.clearUser(); refreshTokens();
      inline('userInfoResult', 'warn', '已退出', '前端删掉了 user_token。令牌本身 7 天内仍有效 —— 这就是 JWT 无状态。');
      toast('已退出用户端', 'success');
    });

    /* --- 管理端 --- */
    const scenarios = {
      ok: { username: 'admin', password: '123456' },
      wrong: { username: 'admin', password: 'wrong' },
      missing: { username: 'notexist', password: '123456' },
      disabled: { username: 'disabled', password: '123456' }
    };
    $$('[data-scenario]').forEach((b) => b.addEventListener('click', () => {
      const s = scenarios[b.dataset.scenario];
      $('#aUsername').value = s.username; $('#aPassword').value = s.password;
      $('#btnAdminLogin').click();
    }));
    $('#btnAdminLogin').addEventListener('click', async () => {
      const body = { username: $('#aUsername').value.trim(), password: $('#aPassword').value.trim() };
      const r = await call({ label: '管理端登录', method: 'POST', path: '/admin/login', body, token: null });
      if (r.res && r.res.code === 200 && r.res.data && r.res.data.token) {
        store.setAdmin(r.res.data.token); refreshTokens();
      }
      showInline('adminLoginResult', r);
    });
    $('#btnAdminInfo').addEventListener('click', async () => {
      await ensureAdminToken();
      const r = await call({ label: '查当前登录人-带令牌', method: 'GET', path: '/admin/info', token: 'admin' });
      showInline('adminInfoResult', r);
    });
    $('#btnAdminInfoNoToken').addEventListener('click', async () => {
      const r = await call({ label: '查当前登录人-不带令牌', method: 'GET', path: '/admin/info', token: null });
      showInline('adminInfoResult', r, '去掉 token 请求头后：');
    });
    $('#btnAdminInfoUserToken').addEventListener('click', async () => {
      const t = await ensureUserToken();
      const r = await call({ label: '查当前登录人-用用户令牌冒充', method: 'GET', path: '/admin/info', token: t || null });
      showInline('adminInfoResult', r, '双密钥隔离：');
    });
    $('#btnAdminLogout').addEventListener('click', async () => {
      await call({ label: '管理端退出登录', method: 'POST', path: '/admin/logout', token: 'admin' });
      store.clearAdmin(); refreshTokens();
      inline('adminInfoResult', 'warn', '已退出', '后端 /admin/logout 是空方法，真正的退出发生在浏览器里。');
      toast('已退出管理端', 'success');
    });
    $('#btnEmployeeDemo').addEventListener('click', () => {
      $('#eUsername').value = 'emp' + String(Date.now()).slice(-7);
      $('#eName').value = '新员工';
      $('#ePhone').value = freshPhone();
      $('#ePassword').value = '';
      toast('已填好一个新账号，点「创建账号」即可', 'success');
    });
    $('#btnAddEmployee').addEventListener('click', async () => {
      const body = {
        username: $('#eUsername').value.trim(),
        name: $('#eName').value.trim(),
        phone: $('#ePhone').value.trim(),
        role: 'EMPLOYEE'
      };
      const pwd = $('#ePassword').value.trim();
      if (pwd) body.password = pwd;
      if (!body.username || !body.name) { toast('请至少填写登录账号和姓名', 'error'); return; }
      const t = await ensureAdminToken();
      const r = await call({ label: '新增员工账号', method: 'POST', path: '/admin/employee', body, token: t || null });
      showInline('employeeResult', r, pwd ? '' : '密码留空 → 后端用默认 123456：');
    });
    $('#btnQueryById').addEventListener('click', async () => {
      const id = ($('#qId').value || '').trim();
      if (!/^\d+$/.test(id)) { toast('请输入数字编号', 'error'); return; }
      await ensureAdminToken();
      const r = await call({ label: '按编号查账号-带令牌', method: 'GET', path: '/admin/employee/' + id, token: 'admin' });
      showInline('employeeByIdResult', r);
    });
    $('#btnQueryByIdNoToken').addEventListener('click', async () => {
      const id = ($('#qId').value || '').trim();
      if (!/^\d+$/.test(id)) { toast('请输入数字编号', 'error'); return; }
      const r = await call({ label: '按编号查账号-不带令牌', method: 'GET', path: '/admin/employee/' + id, token: null });
      showInline('employeeByIdResult', r, '去掉 token 请求头后：');
    });
    $('#btnPwdWrongDemo').addEventListener('click', () => {
      $('#pOld').value = 'wrong'; $('#pNew').value = '654321';
      $('#btnChangePwd').click();
    });
    $('#btnChangePwd').addEventListener('click', async () => {
      const body = { oldPassword: $('#pOld').value.trim(), newPassword: $('#pNew').value.trim() };
      if (!body.oldPassword || !body.newPassword) { toast('请填写原密码和新密码', 'error'); return; }
      const realChange = body.oldPassword === '123456' && body.newPassword.length >= 6;
      if (realChange && !window.confirm('这会真的把 admin 的密码改成「' + body.newPassword + '」。\n\n改完之后教学实验室里用 admin/123456 登录的用例会失败，需要你手动改回来。确定继续吗？')) return;
      const t = await ensureAdminToken();
      const r = await call({ label: '修改密码', method: 'PUT', path: '/admin/password', body, token: t || null });
      showInline('passwordResult', r);
      if (r.res && r.res.code === 200) toast('密码已修改，旧令牌依然有效（JWT 无状态）', 'success');
    });

    /* --- 回车快捷提交 --- */
    ['uPhone', 'uCode'].forEach((id) => $('#' + id).addEventListener('keydown', (e) => { if (e.key === 'Enter') $('#btnUserLogin').click(); }));
    ['aUsername', 'aPassword'].forEach((id) => $('#' + id).addEventListener('keydown', (e) => { if (e.key === 'Enter') $('#btnAdminLogin').click(); }));
    ['qId'].forEach((id) => $('#' + id).addEventListener('keydown', (e) => { if (e.key === 'Enter') $('#btnQueryById').click(); }));

    /* --- 实验室 --- */
    $('#btnRunAll').addEventListener('click', runLab);
    $('#btnClearLab').addEventListener('click', () => { if (!labRunning) renderLabRows(); });
  }

  /* ---------- 启动 ---------- */
  bind();
  renderLabRows();
  refreshTokens();
  checkHealth(true);
})();
