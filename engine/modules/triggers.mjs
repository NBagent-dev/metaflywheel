// P543-M469 的落地：纪律性知识在【动作失败的那一刻】出现，而不是开工前。
//
// ★ 为什么按【动作】索引而不是按内容匹配：
//   P556-M468 证明相似度按字面算会给出无关结果（8 条里 5 条无关，而相关的 3 条字面零重叠）。
//   而纪律性知识的适用时刻【就是它描述的那个具体动作】——所以索引键是动作，不是主题。
//
// ★ 为什么这张表是【发现出来的】：
//   P507-M425：手写清单会漏。表里每一条都必须来自"今天真的失败过的动作"，
//   且必须能指到一条写着"怎么不失败"的沉积。**不许为了凑表而编。**
//
// ★ 边界（诚实的）：
//   完整实现需要引擎钩子（tool 失败 → 查表 → 注入提示），那要改 host.js 并重启。
//   本模块只做**数据层 + 查表逻辑**，可单独测试。

import fs from 'node:fs';
import { assignArm } from './bandit.mjs';   // ★P612：教训渲染臂的确定性分臂（80/20，复用 L3 策略臂）

export const TRIGGERS_VERSION = 1;

// ★P612 L3 执行器：教训渲染臂。
//   lesson-full    = 完整教训（标题 + 纪律 + 上次犯的证据）
//   lesson-compact = 紧凑教训（一行一条，保留纪律与出处，省略证据）
//   lesson-shown   = 未登记识别臂时的 legacy 名称（也是 P609 起自动试次的旧臂名）
//   ★两个识别臂都不隐藏教训，只改呈现密度；默认（无 policy / 空 arms / 只有未识别臂）
//     返回 lesson-shown，渲染与旧版逐字一致。
export const LESSON_ARM_FULL = 'lesson-full';
export const LESSON_ARM_COMPACT = 'lesson-compact';
export const LESSON_ARM_LEGACY = 'lesson-shown';
const LESSON_ARMS = [LESSON_ARM_FULL, LESSON_ARM_COMPACT];

/**
 * 从 policy.arms 里挑出本执行器认识的臂，按登记顺序去重。
 * 第一个识别臂是现任（champion），其余是挑战者。
 * @returns {string[]}
 */
export function lessonArmsOf(state) {
  const pol = state && state.policy;
  const raw = (pol && Array.isArray(pol.arms)) ? pol.arms : [];
  const out = [];
  for (let i = 0; i < raw.length; i++) {
    const id = (typeof raw[i] === 'string') ? raw[i].trim() : '';
    if (id && LESSON_ARMS.indexOf(id) >= 0 && out.indexOf(id) < 0) out.push(id);
  }
  return out;
}

/**
 * 为一次失败选择教训渲染臂。★确定性：同一 seed 两次调用结果相同。
 * @param {object} state 账本状态（只读 state.policy.arms）
 * @param {string} seed  事件种子（host 用「失败类别|工具|时刻」）
 * @param {number} [explorePct] 探索比例（缺省 0.2，同 bandit.DEFAULT_EXPLORE）
 * @returns {string} 识别臂 id；无识别臂时返回 lesson-shown（legacy）
 */
export function chooseLessonArm(state, seed, explorePct) {
  const arms = lessonArmsOf(state);
  if (!arms.length) return LESSON_ARM_LEGACY;
  return assignArm(seed, arms, explorePct) || LESSON_ARM_LEGACY;
}

/** 从文件加载触发器表 */
export function loadTriggers(path) {
  const raw = JSON.parse(fs.readFileSync(String(path), 'utf8'));
  return Array.isArray(raw && raw.triggers) ? raw.triggers : [];
}

/**
 * 查某个动作对应的纪律。
 * @param {Array} triggers 触发器表
 * @param {string} action  动作名（如 'edit-blocked'）
 * @returns {{found:boolean, list:Array}}
 *   ★ 找不到时 found:false —— **不许假装找到了**（否则它会变成"永远说点什么"的噪声源）
 */
export function lookUp(triggers, action) {
  const list = (Array.isArray(triggers) ? triggers : []).filter(function (t) {
    return t && t.trigger === action;
  });
  return { found: list.length > 0, list: list };
}

/**
 * 渲染成一行提示。
 * ★ 与 awarenessLine 同类：**找到时必须说话，找不到时必须沉默**。
 *   —— 沉默在这里是对的：动作成功时不需要提醒（否则提示会变成噪声，而噪声会被忽略）。
 * @returns {string} 找不到返回空串
 */
export function renderTrigger(action, result, arm) {
  if (!result || !result.found) return '';
  const out = [];
  for (const t of result.list) {
    // ★P612：紧凑臂——一行一条；仍保留纪律正文与出处，只省略证据行。
    //   其它任何 arm（含未传、lesson-full、lesson-shown、未识别值）走下方旧格式，逐字不变。
    if (arm === LESSON_ARM_COMPACT) {
      out.push('⚠ 失败纪律「' + action + '」（' + t.sedimentId + '）：' + t.lesson);
      continue;
    }
    out.push('⚠ 动作「' + action + '」失败时该想起的纪律（来自 ' + t.sedimentId + '）：');
    out.push('   · ' + t.lesson);
    if (t.evidence) out.push('   · 上次犯的时候：' + t.evidence);
  }
  return out.join('\n');
}

/**
 * 校验整张表（判据用）。
 * ★ 三条硬要求：
 *   ① 每条必须有 trigger / sedimentId / lesson（缺一条就不可用）
 *   ② trigger 不许重复（重复意味着"同一动作有两个纪律"，那会让人不知道该听哪个）
 *   ③ 每条必须有 evidence（**没有失败证据的条目 = 编出来的**，P507-M425）
 */
export function validateTriggers(triggers) {
  const errs = [];
  const list = Array.isArray(triggers) ? triggers : [];
  if (!list.length) errs.push('触发器表为空');
  const seen = Object.create(null);
  for (let i = 0; i < list.length; i++) {
    const t = list[i] || {};
    const at = '第 ' + (i + 1) + ' 条(' + (t.trigger || '?') + ')';
    if (!t.trigger) errs.push(at + '：缺 trigger');
    if (!t.sedimentId) errs.push(at + '：缺 sedimentId');
    if (!t.lesson) errs.push(at + '：缺 lesson');
    if (!t.evidence) errs.push(at + '：缺 evidence —— 没有失败证据的条目是编出来的');
    if (t.trigger && seen[t.trigger]) errs.push(at + '：trigger 重复（同一动作有两个纪律会让人不知道听哪个）');
    if (t.trigger) seen[t.trigger] = 1;
  }
  return errs;
}

/**
 * 把工具返回（或宿主 result）里的文本拼出来。
 * ★ 只取 {type:'text'} 项——别把结构化字段塞进正则。
 * ★★ 而非文本项要【滤掉】不是填空串：函数名叫 collectText，就该"只收集文本"。
 *    （填 '' 再 join 会留下空行——那是"按位置对齐"，不是"收集"。两者对匹配都无害，
 *      但名字与行为不一致会让下一个人误判。判据 ⑨ 就是用它抓出这一点的。）
 */
export function collectText(result) {
  const c = result && result.content;
  if (!Array.isArray(c)) return '';
  return c
    .map(function (x) { return (x && typeof x.text === 'string') ? x.text : null; })
    .filter(function (x) { return x !== null; })
    .join('\n');
}

/**
 * ★工具失败 → 动作名。
 *
 * ★ 这里用正则匹配文本，**与 P556-M468 的"字面匹配不可靠"不冲突**：
 *   那条说的是"用字面相似去检索【相关沉积】"不可靠（语义相似度做不到）；
 *   而这里判断的是【这次调用是否失败】——**失败标记是结构化的**
 *   （`[exit code: N]` 是硬标记；`has not been read` / `不存在` 是固定短语），
 *   不是语义相似度。
 *
 * ★ 顺序很重要：先特判（edit-blocked / id-guess），再一般（path-guess），最后 exit code。
 *   因为一笔 edit 失败可能同时命中"not found"，而 edit-blocked 更精确。
 *
 * ★ 返回 null 表示"认不出" —— **绝不许硬套一个动作名**（否则会注入无关纪律）。
 */
export function failureToAction(toolName, text) {
  const t = String(text == null ? '' : text);
  const tn = String(toolName == null ? '' : toolName);

  // ★★ 错误短语只看【前 5 行】（①②③），退出码只看【尾部 3 行】（④）—— 而这是 2026-10-18 一个真实误报逼出来的：
  //   起因：我的一个脚本在输出里【打印了一条沉积的标题】，而那个标题含 "not found"，
  //   于是本函数把"输出里有 not found"当成了"读不到路径" ⇒ 误报 path-guess。
  //   ⇒ 而误报比漏报更糟：它会让提示变成噪声，而噪声会被忽略（那就毁掉了整个机制）。
  //   ★ 而真实错误消息的特征是【它在最前面】（工具失败时错误在最前，正常输出在其后）。
  //   ⇒ 所以：错误短语必须在【头部】才算数，不是"全文出现过"。
  const head = t.split('\n').slice(0, 5).join('\n');
  //   ★P613：除了位置，还必须按【工具类型】判定——打印源码里的错误短语不是这次调用失败。

  // ① edit 被读守卫拒（P027-M17 那条纪律治的正是它）
  //   ★P613 负控：只认编辑类工具且只看头部——pwsh 打印 triggers.mjs 源码时，
  //   输出里会出现读守卫的英文短语，曾把一条 exit 0 的命令判成 edit-blocked 并写出假试次。
  if (isEditTool(tn) && /has not been read|file has not been read/i.test(head)) return 'edit-blocked';

  // ② 猜了不存在的沉积 ID（引擎的拒绝语）
  //   ★P613：只认账本工具（mpm_*）且只看头部——打印源码同样可能带出这句拒绝语。
  if (/^mpm_/i.test(tn) && /不存在的沉积 ID|已拒绝/.test(head) && /沉积/.test(t)) return 'id-guess';

  // ③ 猜了路径：读/找失败
  //   ★★ 而这里【按工具类型】判，不是按"第几行"—— 这是判据 ⑩ 用红字教我的：
  //     我最初想用"只看前 5 行"来防误报，但那个阈值是我拍的，而且方向就错了：
  //     **pwsh 打印 "not found" 是完全正常的**（脚本在输出内容），
  //     而 read 只读一个文件，它的 "not found" 就是失败。
  //     ⇒ 所以真正区分的不是"第几行"，是【哪个工具】。
  //     （与 exit code 那条同一个道理：不是"文本里有它"，是"这个工具的失败长这样"。）
  //   ★P613：错误只看头部——read 读到的文件内容深处出现 not found 不是这次调用失败。
  if (isFileTool(tn) && /not found|cannot read|does not exist|路径不存在|找不到.*文件/i.test(head)) return 'path-guess';

  // ④ shell 非零退出（★ 只认非零；0 是成功）
  //   ★ 而且【只有 shell 类工具】才认 —— 否则别的工具输出里偶然出现 "[exit code:" 字样就会误报
  //   （判断放在这里而不是调用方：本函数是"从工具输出推断动作"的拥有者，拆成两处会各自漏判）
  //   ★P613：只看尾部 3 行——命令打印的源码里含 "[exit code: 1]" 字样不是本次退出码
  //   （P612 验收实测：打印 failure-map 判据时，一条 exit 0 的 pwsh 被记成 pwsh-inline-fail）。
  const tail = t.replace(/\s+$/, '').split('\n').slice(-3).join('\n');
  if (isShellTool(tn) && /\[exit code:\s*[1-9]\d*\]/i.test(tail)) return 'pwsh-inline-fail';

  return null;
}

/** 只在"这个工具可能是 shell"时才认 exit code —— 防止 edit 返回里偶然出现 exit code 字样 */
export function isShellTool(toolName) {
  return /^(pwsh|bash|sh|shell|powershell|cmd)$/i.test(String(toolName == null ? '' : toolName));
}

/**
 * ★ 只在"这个工具是【读单一文件】类"时才认 "not found"。
 *   理由：read/edit 的 not found 就是失败；而 pwsh 打印 not found 是在输出内容。
 *   ★ 这是判据 ⑩ 用红字教出来的：我本来想用"只看前 N 行"，但那个阈值是我拍的，
 *     而【工具类型】才是真正的区分依据。
 */
export function isFileTool(toolName) {
  return /^(read|edit|write|write_file|fs_read|fs_write|notebookedit)$/i.test(String(toolName == null ? '' : toolName));
}

/** ★P613：只在编辑类工具上认"未读先改"的守卫错误（打印源码的 shell 输出不算） */
export function isEditTool(toolName) {
  return /^(edit|write|write_file|fs_write|notebookedit)$/i.test(String(toolName == null ? '' : toolName));
}
