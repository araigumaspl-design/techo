// 週案手帳PWA 1ページ描画 & 4bit白黒PDF生成モジュール

export const PAGE = { w: 1654, h: 2339 };

const PT = 200 / 72; // A4(200dpi)での1ptあたりのpx数
const MARGIN = 71; // 約9mmの余白
const FONT = '"Hiragino Sans","BIZ UDPGothic","Yu Gothic UI",Meiryo,sans-serif';
const MEDIA_W = 595.28;
const MEDIA_H = 841.89;

// 200dpi基準のフォントサイズ（教科約11pt、備考約9pt〜6.5pt）
const SUBJ_FS = Math.round(11 * PT);
const NOTE_SIZES = [25, 23, 21, 19.5, 18];
const FOOTER_GAP = 14;
const MAX_FOOTER_H = Math.floor(PAGE.h * 0.3);

// 行頭に置かない日本語禁則文字
const NO_START = new Set(
  '、。，．・：；！？ー〜～ぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮヵヶ々〆' +
  '）)］]｝}」』】〉》〕〗〙〛”’"\'°′″℃%％.,:;!?'
);

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const fontSpec = (px, bold = false) => `${bold ? '700 ' : ''}${px}px ${FONT}`;

function roundRectPath(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function drawFitText(ctx, text, x, y, maxW, px, { bold = false, align = 'center', baseline = 'middle', minScale = 0.72 } = {}) {
  if (!text) return;
  const s = String(text);
  ctx.textAlign = align;
  ctx.textBaseline = baseline;
  ctx.font = fontSpec(px, bold);
  const w = ctx.measureText(s).width;
  if (w <= maxW) {
    ctx.fillText(s, x, y);
    return;
  }
  // 極端に横潰れするのを避けるため、まず文字サイズを下げてから横幅に収める
  const scale = Math.max(minScale, maxW / w);
  ctx.font = fontSpec(px * scale, bold);
  ctx.fillText(s, x, y, maxW);
}

function tokenize(str) {
  // 英数字の連なり（時刻・小数・ページ範囲含む）を途中で切らないよう1塊にする
  return str.match(/[A-Za-z0-9]+(?:[.:/-][A-Za-z0-9]+)*|[\s\S]/gu) || [];
}

function wrapText(ctx, text, maxW) {
  const lines = [];
  const paragraphs = String(text ?? '').split(/\r?\n/);
  for (const para of paragraphs) {
    if (para === '') {
      lines.push('');
      continue;
    }
    const tokens = tokenize(para);
    let cur = [];
    let curStr = '';
    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i];
      if (cur.length === 0 && tok === ' ' && i > 0) continue;

      const nextStr = curStr + tok;
      if (ctx.measureText(nextStr).width <= maxW) {
        cur.push(tok);
        curStr = nextStr;
        continue;
      }

      if (cur.length === 0) {
        // 1トークン自体が幅を超える場合のみ文字単位で折る
        let part = '';
        for (const ch of Array.from(tok)) {
          if (part && ctx.measureText(part + ch).width > maxW) {
            lines.push(part);
            part = ch;
          } else {
            part += ch;
          }
        }
        cur = part ? [part] : [];
        curStr = part;
        continue;
      }

      if (tok.length === 1 && NO_START.has(tok) && cur.length > 1) {
        const last = cur[cur.length - 1];
        if (!NO_START.has(last) && ctx.measureText(last + tok).width <= maxW) {
          cur.pop();
          lines.push(cur.join('').trimEnd());
          cur = [last, tok];
          curStr = last + tok;
          continue;
        }
      }

      lines.push(curStr.trimEnd());
      if (tok === ' ') {
        cur = [];
        curStr = '';
        continue;
      }
      if (ctx.measureText(tok).width > maxW) {
        cur = [];
        curStr = '';
        i--;
      } else {
        cur = [tok];
        curStr = tok;
      }
    }
    if (curStr !== '') lines.push(curStr);
  }
  return lines;
}

function truncateLineWithTag(ctx, line, tag, maxW) {
  const suffix = `…${tag}`;
  if (ctx.measureText(line + suffix).width <= maxW) return line + suffix;
  const chars = Array.from(line);
  while (chars.length > 0) {
    chars.pop();
    const cand = chars.join('').trimEnd() + suffix;
    if (ctx.measureText(cand).width <= maxW) return cand;
  }
  return suffix;
}

function parseRatio(r) {
  if (typeof r === 'number' && r > 0) return r;
  const s = String(r ?? '1').trim();
  const m = s.match(/^(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/);
  if (m && Number(m[2]) > 0) return Number(m[1]) / Number(m[2]);
  const n = Number(s);
  return n > 0 ? n : 1;
}

function formatRowRef(row) {
  const label = String(row?.label ?? '').trim();
  return /^\d+$/.test(label) ? `${label}限` : label;
}

function formatDayRef(day) {
  const date = day?.date ?? '';
  const dow = day?.dow ? `(${day.dow})` : '';
  return `${date}${dow}`;
}

function isMergedDay(day) {
  return typeof day?.off === 'string' || Boolean(day?.narrow);
}

function computeColumns(days, x0, totalW) {
  const labelW = 112;
  const areaW = totalW - labelW;
  const weights = days.map(d => (d?.narrow ? 0.52 : 1));
  const sumW = weights.reduce((a, b) => a + b, 0) || 1;
  const cols = [];
  let acc = 0;
  for (let i = 0; i < days.length; i++) {
    const x = x0 + labelW + Math.round((acc / sumW) * areaW);
    acc += weights[i];
    const nextX = i === days.length - 1
      ? x0 + totalW
      : x0 + labelW + Math.round((acc / sumW) * areaW);
    cols.push({ x, w: nextX - x });
  }
  return { labelX: x0, labelW, cols };
}

function computeRowMetrics(rows, tableTop, tableH) {
  const headerH = 50;
  const eventH = clamp(Math.round(tableH * 0.085), 108, 192);
  const bodyH = Math.max(40, tableH - headerH - eventH);
  const n = rows.length;
  const heights = new Array(n).fill(0);

  if (n === 0) return { headerH, eventH, rowYs: [], rowHs: [] };

  const lessonCount = rows.filter(r => r?.lesson).length;
  const nonLessonCount = n - lessonCount;

  if (lessonCount === 0 || nonLessonCount === 0) {
    let used = 0;
    for (let i = 0; i < n; i++) {
      const h = i === n - 1 ? bodyH - used : Math.round((bodyH * (i + 1)) / n) - used;
      heights[i] = h;
      used += h;
    }
  } else {
    // 非授業行は1行備考のみなので低く抑え、残りを授業行に配分する
    const rawNonH = (bodyH * 0.34) / (lessonCount + nonLessonCount * 0.34);
    const nonH = Math.round(clamp(rawNonH, 40, 74));
    const remLessonH = Math.max(lessonCount * 40, bodyH - nonH * nonLessonCount);
    let lessonIdx = 0;
    let usedLesson = 0;
    for (let i = 0; i < n; i++) {
      if (rows[i]?.lesson) {
        lessonIdx++;
        const h = lessonIdx === lessonCount
          ? remLessonH - usedLesson
          : Math.round((remLessonH * lessonIdx) / lessonCount) - usedLesson;
        heights[i] = h;
        usedLesson += h;
      } else {
        heights[i] = nonH;
      }
    }
  }

  const rowYs = [];
  let y = tableTop + headerH + eventH;
  for (let i = 0; i < n; i++) {
    rowYs.push(y);
    y += heights[i];
  }
  return { headerH, eventH, rowYs, rowHs: heights };
}

function calcSubjAreaH(cellH) {
  return Math.round(clamp(cellH * 0.4, 34, 50));
}

function layoutEventCell(ctx, events, colW, eventH, nextTag) {
  if (!events || events.length === 0) return null;
  const padX = 8;
  const padY = 6;
  const maxW = Math.max(20, colW - padX * 2);
  const availH = Math.max(18, eventH - padY * 2);

  for (const fs of NOTE_SIZES) {
    const lineH = Math.ceil(fs * 1.24);
    const gap = Math.round(fs * 0.22);
    const blocks = [];
    let totalH = 0;
    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      const own = Boolean(ev?.own);
      ctx.font = fontSpec(fs, own);
      const lines = wrapText(ctx, ev?.text ?? '', own ? Math.max(16, maxW - 5) : maxW);
      blocks.push({ own, lines });
      totalH += lines.length * lineH + (i > 0 ? gap : 0);
    }
    if (totalH <= availH) {
      return { fs, lineH, gap, blocks, padX, padY, overflow: false };
    }
  }

  // 最小サイズでも入らない分は表の下に送り、最終表示行に※番号を付ける
  const fs = NOTE_SIZES[NOTE_SIZES.length - 1];
  const lineH = Math.ceil(fs * 1.24);
  const gap = Math.round(fs * 0.22);
  const tag = nextTag();
  const shown = [];
  let y = 0;
  let lastBlock = null;

  for (let i = 0; i < events.length; i++) {
    const ev = events[i];
    const own = Boolean(ev?.own);
    const addGap = shown.length > 0 ? gap : 0;
    if (y + addGap + lineH > availH) break;
    ctx.font = fontSpec(fs, own);
    const lines = wrapText(ctx, ev?.text ?? '', own ? Math.max(16, maxW - 5) : maxW);
    const kept = [];
    let curY = y + addGap;
    for (const ln of lines) {
      if (curY + lineH > availH) break;
      kept.push(ln);
      curY += lineH;
    }
    if (kept.length > 0) {
      lastBlock = { own, lines: kept };
      shown.push(lastBlock);
      y = curY;
    }
    if (kept.length < lines.length) break;
  }

  if (lastBlock) {
    ctx.font = fontSpec(fs, lastBlock.own);
    const lastIdx = lastBlock.lines.length - 1;
    const lastMaxW = lastBlock.own ? Math.max(16, maxW - 5) : maxW;
    lastBlock.lines[lastIdx] = truncateLineWithTag(ctx, lastBlock.lines[lastIdx], tag, lastMaxW);
  } else {
    shown.push({ own: false, lines: [`…${tag}`] });
  }

  const fullText = events
    .map(ev => `${ev?.own ? '●' : ''}${String(ev?.text ?? '').replace(/\r?\n+/g, ' ').trim()}`)
    .filter(Boolean)
    .join(' / ');

  return { fs, lineH, gap, blocks: shown, padX, padY, overflow: true, tag, fullText };
}

function layoutLessonNote(ctx, cell, colW, cellH, nextTag) {
  const hasNote = Boolean(cell?.note && String(cell.note).length > 0);
  // 交換のコマの「特」は、クラスの授業の枠に描く
  const sp = Boolean(cell?.sp) && !cell?.ex;
  if (!hasNote && !sp) return null;

  const hasHeader = Boolean(cell?.free || cell?.home || (cell?.parts && cell.parts.length > 0));
  const subjAreaH = hasHeader ? calcSubjAreaH(cellH) : 0;
  const padX = cell?.ex ? 11 : 8;
  const topY = hasHeader ? subjAreaH + 10 : 8;
  const padB = 6;
  const maxW = Math.max(20, colW - padX * 2);
  const availH = Math.max(0, cellH - topY - padB);

  if (!hasNote) {
    const fs = Math.min(NOTE_SIZES[0], Math.max(16, availH - 4));
    return { fs, lineH: Math.ceil(fs * 1.24), sp: true, spH: Math.ceil(fs * 1.18), lines: [], topY, padX, overflow: false };
  }

  const noteStr = String(cell.note);
  for (const fs of NOTE_SIZES) {
    const lineH = Math.ceil(fs * 1.24);
    const spH = sp ? Math.ceil(fs * 1.18) + 4 : 0;
    ctx.font = fontSpec(fs, false);
    const lines = wrapText(ctx, noteStr, maxW);
    if (spH + lines.length * lineH <= availH) {
      return { fs, lineH, sp, spH, lines, topY, padX, overflow: false };
    }
  }

  const fs = NOTE_SIZES[NOTE_SIZES.length - 1];
  const lineH = Math.ceil(fs * 1.24);
  const spH = sp ? Math.ceil(fs * 1.18) + 4 : 0;
  const tag = nextTag();
  ctx.font = fontSpec(fs, false);
  const allLines = wrapText(ctx, noteStr, maxW);
  const maxLines = Math.floor((availH - spH) / lineH);

  let lines;
  let inlineTagWithSp = false;
  if (maxLines <= 0) {
    // 枠が極端に低く「特」の下に1行も置けないときは「特」の右に省略記号を出す
    lines = [`…${tag}`];
    inlineTagWithSp = sp;
  } else {
    lines = allLines.slice(0, maxLines);
    lines[maxLines - 1] = truncateLineWithTag(ctx, lines[maxLines - 1], tag, maxW);
  }

  const clean = noteStr.replace(/\r?\n+/g, ' ').trim();
  const fullText = sp ? `[特] ${clean}` : clean;
  return { fs, lineH, sp, spH, lines, topY, padX, inlineTagWithSp, overflow: true, tag, fullText };
}

function layoutNonLessonNote(ctx, cell, colW, cellH, nextTag) {
  const sp = Boolean(cell?.sp);
  const raw = cell?.note ? String(cell.note).replace(/\r?\n+/g, ' ').trim() : '';
  if (!raw && !sp) return null;

  const padX = 8;
  const maxW = Math.max(20, colW - padX * 2);

  if (!raw) {
    const fs = Math.min(NOTE_SIZES[0], Math.max(16, cellH - 12));
    return { fs, sp: true, text: '', padX, overflow: false };
  }

  for (const fs of NOTE_SIZES) {
    if (fs > cellH - 8) continue;
    const spW = sp ? Math.ceil(fs * 1.25) + 6 : 0;
    ctx.font = fontSpec(fs, false);
    if (ctx.measureText(raw).width <= Math.max(16, maxW - spW)) {
      return { fs, sp, text: raw, padX, overflow: false };
    }
  }

  const fs = Math.min(NOTE_SIZES[NOTE_SIZES.length - 1], Math.max(15, cellH - 8));
  const spW = sp ? Math.ceil(fs * 1.25) + 6 : 0;
  const tag = nextTag();
  ctx.font = fontSpec(fs, false);
  const text = truncateLineWithTag(ctx, raw, tag, Math.max(16, maxW - spW));
  const fullText = sp ? `[特] ${raw}` : raw;
  return { fs, sp, text, padX, overflow: true, tag, fullText };
}

function layoutFooterItems(ctx, footnotes, totalW) {
  if (footnotes.length === 0) return { h: 0, cols: 1, fs: 21, lineH: 26, columns: [] };

  // 1段組で読みやすく組み、紙の3割に収まらないときだけ縮小や2段組を使う
  const configs = [
    { cols: 1, fs: 21 },
    { cols: 1, fs: 19.5 },
    { cols: 1, fs: 18 },
    { cols: 2, fs: 18 },
    { cols: 2, fs: 16.5 },
  ];

  const colGap = 24;
  const topPad = 10;
  const itemGap = 4;

  function build(cfg) {
    const colW = cfg.cols === 1 ? totalW : Math.floor((totalW - colGap) / 2);
    const lineH = Math.ceil(cfg.fs * 1.28);
    const items = footnotes.map(fn => {
      const prefix = `${fn.tag} ${fn.header}: `;
      ctx.font = fontSpec(cfg.fs, true);
      const prefixW = ctx.measureText(prefix).width;
      const indent = ctx.measureText(`${fn.tag} `).width;

      ctx.font = fontSpec(cfg.fs, false);
      const firstAvail = colW - prefixW;
      let firstBody = '';
      let restText = fn.text;

      if (firstAvail > cfg.fs * 2) {
        // 1行目は見出しの残り幅に収まる分だけ切り出す
        const firstLines = wrapText(ctx, fn.text, firstAvail);
        firstBody = firstLines[0] ?? '';
        // 元のテキストから1行目分を除いて残りをぶら下げ幅で折り返す
        restText = fn.text.slice(firstBody.length).replace(/^ +/, '');
        // 追い出し等で長さがずれるのを防ぐため、先頭一致しない場合は全行をぶら下げ幅で組み直す
        if (!fn.text.startsWith(firstBody)) {
          const tokens = tokenize(fn.text);
          let acc = '';
          let idx = 0;
          for (; idx < tokens.length; idx++) {
            const t = tokens[idx];
            if (ctx.measureText(acc + t).width > firstAvail) break;
            acc += t;
          }
          firstBody = acc.trimEnd();
          restText = tokens.slice(idx).join('').replace(/^ +/, '');
        }
      }

      const restLines = restText ? wrapText(ctx, restText, Math.max(40, colW - indent)) : [];
      const h = (1 + restLines.length) * lineH + itemGap;
      return { fn, prefix, prefixW, indent, firstBody, restLines, h };
    });

    if (cfg.cols === 1) {
      const h = topPad + items.reduce((s, it) => s + it.h, 0);
      return { ...cfg, colW, colGap, lineH, topPad, columns: [items], h };
    }

    // 2段組は左列から順に最大高さの範囲で詰める
    const totalItemH = items.reduce((s, it) => s + it.h, 0);
    const targetColH = Math.min(MAX_FOOTER_H - topPad - lineH / 2, Math.ceil(totalItemH / 2) + lineH);
    // 右の列にも入らない分は、続きのページへ送る。最後の1行は「続き」の案内に空けておく
    const rightMax = MAX_FOOTER_H - topPad - lineH;
    const left = [];
    const right = [];
    const rest = [];
    let lh = 0;
    let rh = 0;
    let toRight = false;
    for (const it of items) {
      if (!toRight && lh + it.h <= targetColH) {
        left.push(it);
        lh += it.h;
      } else if (!rest.length && rh + it.h <= rightMax) {
        toRight = true;
        right.push(it);
        rh += it.h;
      } else {
        toRight = true;
        rest.push(it.fn);
      }
    }
    const h = rest.length ? MAX_FOOTER_H : topPad + Math.max(lh, rh);
    return { ...cfg, colW, colGap, lineH, topPad, columns: [left, right], h, rest };
  }

  let last = null;
  for (const cfg of configs) {
    last = build(cfg);
    if (last.h <= MAX_FOOTER_H && !last.rest?.length) return last;
  }
  return { ...last, h: MAX_FOOTER_H };
}

function solveLayout(ctx, week, tableTop, availTotalH, contentW) {
  const rows = Array.isArray(week?.rows) ? week.rows : [];
  const days = Array.isArray(week?.days) ? week.days : [];
  const colLayout = computeColumns(days, MARGIN, contentW);

  let footerH = 0;
  let result = null;

  // 注釈が増えると表が縮み追加の注釈が生じ得るため、単調増加で固定点まで反復する
  for (let iter = 0; iter < 5; iter++) {
    const tableH = availTotalH - (footerH > 0 ? footerH + FOOTER_GAP : 0);
    const rowMetrics = computeRowMetrics(rows, tableTop, tableH);
    const footnotes = [];
    const nextTag = () => `※${footnotes.length + 1}`;
    const dayPlans = [];

    for (let d = 0; d < days.length; d++) {
      const day = days[d] || {};
      const colW = colLayout.cols[d].w;
      const dayRef = formatDayRef(day);

      const evPlan = layoutEventCell(ctx, day.events, colW, rowMetrics.eventH, nextTag);
      if (evPlan?.overflow) {
        footnotes.push({ tag: evPlan.tag, header: `${dayRef} 行事`, text: evPlan.fullText });
      }

      const cellPlans = [];
      if (!isMergedDay(day)) {
        const cells = Array.isArray(day.cells) ? day.cells : [];
        for (let r = 0; r < rows.length; r++) {
          const row = rows[r] || {};
          const cell = cells[r];
          if (!cell || cell.gone) {
            cellPlans.push(null);
            continue;
          }
          const plan = row.lesson
            ? layoutLessonNote(ctx, cell, colW, rowMetrics.rowHs[r], nextTag)
            : layoutNonLessonNote(ctx, cell, colW, rowMetrics.rowHs[r], nextTag);
          if (plan?.overflow) {
            footnotes.push({ tag: plan.tag, header: `${dayRef} ${formatRowRef(row)}`, text: plan.fullText });
          }
          cellPlans.push(plan);
        }
      }
      dayPlans.push({ evPlan, cellPlans });
    }

    const footer = layoutFooterItems(ctx, footnotes, contentW);
    result = { colLayout, rowMetrics, tableH, dayPlans, footer };

    const nextFooterH = footer.h;
    if (nextFooterH <= footerH + 1) break;
    footerH = Math.min(MAX_FOOTER_H, nextFooterH);
  }

  return result;
}

function drawSpBadge(ctx, x, y, size) {
  const w = Math.ceil(size * 1.12);
  const h = Math.ceil(size * 1.12);
  ctx.save();
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#222222';
  ctx.lineWidth = 1.6;
  roundRectPath(ctx, x, y, w, h, 4);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#000000';
  drawFitText(ctx, '特', x + w / 2, y + h / 2 + 0.5, w - 4, size * 0.82, { bold: true });
  ctx.restore();
  return { w, h };
}

function drawSubjectBox(ctx, cell, x, y, w, h) {
  const padX = 7;
  const padT = 5;
  const boxX = x + padX;
  const boxY = y + padT;
  const boxW = Math.max(16, w - padX * 2);
  const boxH = Math.max(24, h - padT);

  if (cell.free) {
    ctx.save();
    ctx.strokeStyle = '#444444';
    ctx.lineWidth = 2;
    ctx.setLineDash([7, 5]);
    roundRectPath(ctx, boxX, boxY, boxW, boxH, 7);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#333333';
    drawFitText(ctx, '空き', boxX + boxW / 2, boxY + boxH / 2 + 1, boxW - 10, Math.min(SUBJ_FS, boxH * 0.68), { bold: true });
    ctx.restore();
    return;
  }

  if (cell.home) {
    ctx.save();
    ctx.fillStyle = '#dddddd';
    ctx.strokeStyle = '#666666';
    ctx.lineWidth = 2;
    roundRectPath(ctx, boxX, boxY, boxW, boxH, 7);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#222222';
    drawFitText(ctx, '下校', boxX + boxW / 2, boxY + boxH / 2 + 1, boxW - 10, Math.min(SUBJ_FS, boxH * 0.68), { bold: true });
    ctx.restore();
    return;
  }

  const parts = Array.isArray(cell.parts) ? cell.parts.slice(0, 3) : [];
  if (parts.length === 0) return;

  const split = parts.length > 1;
  const gap = split ? 4 : 0;
  const ratios = parts.map(p => parseRatio(p?.r));
  const sumR = ratios.reduce((a, b) => a + b, 0) || 1;
  const innerTotalW = boxW - gap * (parts.length - 1);

  let curX = boxX;
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i] || {};
    const pw = i === parts.length - 1
      ? boxX + boxW - curX
      : Math.max(20, Math.round((ratios[i] / sumR) * innerTotalW));
    const hasMark = Boolean(p.mark && String(p.mark).trim());
    const showRatio = Boolean(p.r && String(p.r).trim() !== '1');

    ctx.save();
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = hasMark ? '#000000' : '#222222';
    ctx.lineWidth = hasMark ? 4.5 : 2;
    roundRectPath(ctx, curX, boxY, pw, boxH, 7);
    ctx.fill();
    ctx.stroke();

    const inset = hasMark ? 6 : 5;
    let textLeft = curX + inset;
    let textRight = curX + pw - inset;

    // 単独コマに印があるときだけ、教科名の左に黒地白文字の小さな印を描く
    if (hasMark && !split) {
      const markText = String(p.mark).trim();
      const badgeFs = Math.min(18, Math.round(boxH * 0.42));
      ctx.font = fontSpec(badgeFs, true);
      const badgeW = Math.min(Math.round(pw * 0.36), Math.max(30, Math.ceil(ctx.measureText(markText).width) + 12));
      const badgeH = Math.round(boxH * 0.64);
      const badgeY = boxY + Math.round((boxH - badgeH) / 2);
      ctx.fillStyle = '#000000';
      roundRectPath(ctx, textLeft, badgeY, badgeW, badgeH, 4);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      drawFitText(ctx, markText, textLeft + badgeW / 2, badgeY + badgeH / 2 + 0.5, badgeW - 6, badgeFs, { bold: true });
      textLeft += badgeW + 5;
    }

    const availW = Math.max(12, textRight - textLeft);
    const centerX = textLeft + availW / 2;
    ctx.fillStyle = '#000000';

    if (showRatio) {
      // 教科名のすぐ右に割合を添える。長い名前は、割合の分を残して縮める
      const nameFs = Math.min(SUBJ_FS - 3, boxH * 0.6), ratioFs = Math.min(17, boxH * 0.4);
      ctx.font = fontSpec(ratioFs);
      const ratioW = ctx.measureText(String(p.r)).width + 3;
      ctx.font = fontSpec(nameFs, true);
      const fullW = ctx.measureText(p.name ?? '').width;
      if (fullW > (availW - ratioW) * 1.3) {
        // 横に並べるとつぶれる長い名前は、割合を下の段に置く
        drawFitText(ctx, p.name ?? '', centerX, boxY + boxH * 0.36, availW, Math.min(nameFs, boxH * 0.5));
        drawFitText(ctx, String(p.r), centerX, boxY + boxH * 0.78, availW, Math.min(ratioFs, boxH * 0.32));
        ctx.restore();
        curX += pw + gap;
        continue;
      }
      const nameW = Math.min(fullW, availW - ratioW);
      const left = centerX - (nameW + ratioW) / 2, midY = boxY + boxH / 2 + 1;
      drawFitText(ctx, p.name ?? '', left + nameW / 2, midY, nameW + 1, nameFs, { bold: true });
      ctx.fillStyle = '#333333';
      drawFitText(ctx, String(p.r), left + nameW + 3 + (ratioW - 3) / 2, midY + 2, ratioW, ratioFs);
    } else {
      const nameFs = Math.min(SUBJ_FS, boxH * 0.66);
      drawFitText(ctx, p.name ?? '', centerX, boxY + boxH / 2 + 1, availW, nameFs, { bold: true });
    }
    ctx.restore();

    curX += pw + gap;
  }
}

// 右上の見出し「⇔行き先」と備考欄を、間に線のないL字の1つの枠にする
function drawExArrow(ctx, x, y, w, h) {
  const X = v => x + (v / 24) * w, Y = v => y + (v / 18) * h;
  ctx.save();
  ctx.setLineDash([]);
  ctx.lineWidth = 2.6;
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.beginPath();
  for (const [a, ...rest] of [[[7, 2], [1.5, 9], [7, 16]], [[17, 2], [22.5, 9], [17, 16]], [[4, 6], [20, 6]], [[4, 12], [20, 12]]]) {
    ctx.moveTo(X(a[0]), Y(a[1]));
    for (const p of rest) ctx.lineTo(X(p[0]), Y(p[1]));
  }
  ctx.stroke();
  ctx.restore();
}

function drawExFrame(ctx, ex, x, y, w, h, subjH) {
  const l = x + 4, r = x + w - 4, mid = x + Math.round(w / 2) + 2, top = y + 5, step = y + subjH + 6, bottom = y + h - 3;
  const pts = [[mid, top], [r, top], [r, bottom], [l, bottom], [l, step], [mid, step]];
  ctx.save();
  ctx.strokeStyle = '#000000';
  ctx.lineWidth = 2.5;
  if (ex.dash) ctx.setLineDash([7, 5]);
  ctx.beginPath();
  ctx.moveTo((mid + r) / 2, top);
  for (let i = 1; i <= pts.length; i++) {
    const p = pts[i % pts.length], n = pts[(i + 1) % pts.length];
    ctx.arcTo(p[0], p[1], n[0], n[1], i % pts.length === 5 ? 0 : 6);
  }
  ctx.closePath();
  ctx.stroke();
  ctx.fillStyle = '#000000';
  // 矢印と教科名を、まとめて中央に置く
  const name = ex.text.slice(1), fs = Math.min(SUBJ_FS, (step - top) * 0.66), room = r - mid - 10;
  const aw = Math.min(fs * 1.25, room * 0.36), ah = aw * 0.7;
  ctx.font = fontSpec(fs, true);
  // 長い名前は、つぶさずに2段にする
  const lines = name.length > 3 && ctx.measureText(name).width > room - aw - 3 ? [name.slice(0, Math.ceil(name.length / 2)), name.slice(Math.ceil(name.length / 2))] : [name];
  const lfs = lines.length > 1 ? Math.min(fs, (step - top) * 0.46) : fs;
  ctx.font = fontSpec(lfs, true);
  const tw = Math.min(Math.max(...lines.map(t => ctx.measureText(t).width)), room - aw - 3);
  const ax = (mid + r) / 2 - (aw + 3 + tw) / 2, cy = (top + step) / 2 + 1;
  drawExArrow(ctx, ax, cy - ah / 2, aw, ah);
  lines.forEach((t, k) => drawFitText(ctx, t, ax + aw + 3 + tw / 2, cy + (k - (lines.length - 1) / 2) * lfs * 1.08, tw + 1, lfs, { bold: true }));
  ctx.restore();
}

function drawCellBody(ctx, row, cell, plan, x, y, w, h) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x + 0.5, y + 0.5, w - 1, h - 1);
  ctx.clip();

  if (cell === null || cell === undefined) {
    ctx.fillStyle = '#f8f8f8';
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = '#bbbbbb';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(x + w, y);
    ctx.lineTo(x, y + h);
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (cell.gone) {
    ctx.fillStyle = '#dddddd';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = '#444444';
    drawFitText(ctx, '下校', x + w / 2, y + h / 2, w - 12, Math.min(24, h * 0.55), { bold: false });
    ctx.restore();
    return;
  }

  if (!row?.lesson) {
    if (plan) {
      let tx = x + plan.padX;
      const cy = y + h / 2;
      if (plan.sp) {
        const sz = Math.min(plan.fs, h - 10);
        const b = drawSpBadge(ctx, tx, cy - Math.ceil(sz * 1.12) / 2, sz);
        tx += b.w + 6;
      }
      if (plan.text) {
        ctx.fillStyle = '#111111';
        ctx.font = fontSpec(plan.fs, false);
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(plan.text, tx, cy + 0.5, Math.max(12, x + w - plan.padX - tx));
      }
    }
    ctx.restore();
    return;
  }

  const hasHeader = Boolean(cell.free || cell.home || (cell.parts && cell.parts.length > 0));
  if (cell.ex) {
    const subjH = calcSubjAreaH(h);
    if (hasHeader) drawSubjectBox(ctx, cell, x, y, Math.round(w / 2) + 4, subjH);
    drawExFrame(ctx, cell.ex, x, y, w, h, subjH);
    if (cell.sp) drawSpBadge(ctx, x + 9, y + 7, 16);
  } else if (hasHeader) {
    drawSubjectBox(ctx, cell, x, y, w, calcSubjAreaH(h));
  }

  if (plan) {
    let curY = y + plan.topY;
    const textX = x + plan.padX;
    const maxW = Math.max(12, w - plan.padX * 2);

    if (plan.sp) {
      const b = drawSpBadge(ctx, textX, curY, plan.fs);
      if (plan.inlineTagWithSp && plan.lines[0]) {
        ctx.fillStyle = '#111111';
        ctx.font = fontSpec(plan.fs, false);
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(plan.lines[0], textX + b.w + 5, curY + b.h / 2, Math.max(12, maxW - b.w - 5));
        ctx.restore();
        return;
      }
      curY += plan.spH;
    }

    ctx.fillStyle = '#111111';
    ctx.font = fontSpec(plan.fs, false);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    for (const line of plan.lines) {
      ctx.fillText(line, textX, curY, maxW);
      curY += plan.lineH;
    }
  }

  ctx.restore();
}

function drawMergedDayBody(ctx, day, x, y, w, h) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x + 0.5, y + 0.5, w - 1, h - 1);
  ctx.clip();

  if (typeof day?.off === 'string') {
    ctx.fillStyle = '#dddddd';
    ctx.fillRect(x, y, w, h);
    const padX = 10;
    const maxW = Math.max(20, w - padX * 2);
    const reason = day.off.trim();
    const titleFs = Math.min(34, Math.max(22, Math.round(w * 0.24)));
    const reasonFs = Math.min(24, Math.max(18, Math.round(w * 0.16)));

    ctx.fillStyle = '#111111';
    ctx.font = fontSpec(reasonFs, false);
    const reasonLines = reason ? wrapText(ctx, reason, maxW) : [];
    const reasonLineH = Math.ceil(reasonFs * 1.32);
    const totalH = titleFs + (reasonLines.length ? 16 + reasonLines.length * reasonLineH : 0);
    let cy = y + Math.max(24, (h - totalH) / 2);

    drawFitText(ctx, '休み', x + w / 2, cy + titleFs / 2, maxW, titleFs, { bold: true });
    cy += titleFs + 16;

    ctx.font = fontSpec(reasonFs, false);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#222222';
    for (const ln of reasonLines) {
      ctx.fillText(ln, x + w / 2, cy, maxW);
      cy += reasonLineH;
    }
  } else {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x, y, w, h);
  }
  ctx.restore();
}

function drawEventsCell(ctx, evPlan, x, y, w, h) {
  if (!evPlan) return;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x + 0.5, y + 0.5, w - 1, h - 1);
  ctx.clip();

  let curY = y + evPlan.padY;
  const textX = x + evPlan.padX;
  const maxW = Math.max(12, w - evPlan.padX * 2);

  for (let i = 0; i < evPlan.blocks.length; i++) {
    const blk = evPlan.blocks[i];
    if (i > 0) curY += evPlan.gap;
    const blockTop = curY;

    ctx.fillStyle = blk.own ? '#000000' : '#222222';
    ctx.font = fontSpec(evPlan.fs, blk.own);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    for (const ln of blk.lines) {
      ctx.fillText(ln, textX + (blk.own ? 5 : 0), curY, maxW - (blk.own ? 5 : 0));
      curY += evPlan.lineH;
    }

    if (blk.own) {
      // 自分の予定を白黒で一目で区別できるよう左端に細い黒バーを添える
      ctx.fillStyle = '#000000';
      ctx.fillRect(textX - 1, blockTop + 2, 3, Math.max(4, curY - blockTop - 5));
    }
  }
  ctx.restore();
}

function drawFooter(ctx, footer, x0, y0, totalW, maxH) {
  const clipH = Math.min(footer?.h ?? 0, maxH);
  if (clipH <= 0) return;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x0, y0, totalW, clipH);
  ctx.clip();

  ctx.strokeStyle = '#555555';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(x0, y0 + 1);
  ctx.lineTo(x0 + totalW, y0 + 1);
  ctx.stroke();

  const maxY = y0 + clipH;
  for (let c = 0; c < footer.columns.length; c++) {
    const cx = x0 + c * (footer.colW + footer.colGap);
    let cy = y0 + footer.topPad;

    for (const it of footer.columns[c]) {
      if (cy + footer.lineH > maxY) break;

      ctx.fillStyle = '#000000';
      ctx.font = fontSpec(footer.fs, true);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(it.prefix, cx, cy);

      ctx.fillStyle = '#111111';
      ctx.font = fontSpec(footer.fs, false);
      if (it.firstBody) {
        ctx.fillText(it.firstBody, cx + it.prefixW, cy, Math.max(10, footer.colW - it.prefixW));
      }
      cy += footer.lineH;

      for (let i = 0; i < it.restLines.length; i++) {
        if (cy + footer.lineH > maxY) break;
        const isClippedEnd = cy + footer.lineH * 2 > maxY && i < it.restLines.length - 1;
        const text = isClippedEnd
          ? `${Array.from(it.restLines[i]).slice(0, -1).join('')}…`
          : it.restLines[i];
        ctx.fillText(text, cx + it.indent, cy, Math.max(10, footer.colW - it.indent));
        cy += footer.lineH;
      }
      cy += 4;
    }
  }
  if (footer.rest?.length) {
    ctx.fillStyle = '#000000';
    drawFitText(ctx, `${footer.rest[0].tag}からは次のページ`, x0 + totalW, maxY - footer.lineH / 2, footer.colW, footer.fs, { bold: true, align: 'right' });
  }
  ctx.restore();
}

// 表の下に入りきらなかった注釈を、続きのページに書く。残りの行を返す
function drawRest(ctx, week, lines) {
  const fs = 21, lineH = 28, top = MARGIN + 70, maxW = PAGE.w - MARGIN * 2;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, PAGE.w, PAGE.h);
  ctx.fillStyle = '#000000';
  drawFitText(ctx, `${week.title ?? ''} の続き`, MARGIN, MARGIN + 28, maxW, 34, { bold: true, align: 'left' });
  const n = Math.floor((PAGE.h - MARGIN - top) / lineH);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  lines.slice(0, n).forEach((l, i) => {
    ctx.font = fontSpec(fs, l.head);
    ctx.fillText(l.text, MARGIN + (l.head ? 0 : 24), top + i * lineH);
  });
  return lines.slice(n);
}
function restLines(ctx, rest) {
  return rest.flatMap(fn => {
    ctx.font = fontSpec(21);
    return [{ head: true, text: `${fn.tag} ${fn.header}` }, ...wrapText(ctx, fn.text, PAGE.w - MARGIN * 2 - 24).map(text => ({ head: false, text }))];
  });
}

export function drawWeek(ctx, week) {
  ctx.save();
  // 呼び出し側が変形していない小さなプレビューcanvasにも自動で収まるようにする
  const m = ctx.getTransform();
  const isIdentity = m.a === 1 && m.b === 0 && m.c === 0 && m.d === 1 && m.e === 0 && m.f === 0;
  if (isIdentity && ctx.canvas && (ctx.canvas.width !== PAGE.w || ctx.canvas.height !== PAGE.h)) {
    ctx.scale(ctx.canvas.width / PAGE.w, ctx.canvas.height / PAGE.h);
  }

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, PAGE.w, PAGE.h);

  const contentW = PAGE.w - MARGIN * 2;
  const headerH = 52;
  const tableTop = MARGIN + headerH + 8;
  const availTotalH = PAGE.h - MARGIN - tableTop;

  // ページ題名（左）と学級（右）
  const title = String(week?.title ?? '');
  const klass = String(week?.klass ?? '');
  const klassMaxW = klass ? Math.min(360, contentW * 0.28) : 0;
  const titleMaxW = contentW - klassMaxW - (klass ? 24 : 0);
  ctx.fillStyle = '#000000';
  drawFitText(ctx, title, MARGIN, MARGIN + headerH * 0.56, titleMaxW, 42, { bold: true, align: 'left' });
  if (klass) {
    drawFitText(ctx, klass, MARGIN + contentW, MARGIN + headerH * 0.6, klassMaxW, 34, { bold: true, align: 'right' });
  }

  const rows = Array.isArray(week?.rows) ? week.rows : [];
  const days = Array.isArray(week?.days) ? week.days : [];
  const solved = solveLayout(ctx, week, tableTop, availTotalH, contentW);
  const { colLayout, rowMetrics, tableH, dayPlans, footer } = solved;
  const { labelX, labelW, cols } = colLayout;
  const { headerH: thH, eventH, rowYs, rowHs } = rowMetrics;

  const eventY = tableTop + thH;
  const bodyY = eventY + eventH;
  const tableBottom = tableTop + tableH;

  // 日付ヘッダー行
  ctx.fillStyle = '#eeeeee';
  ctx.fillRect(labelX, tableTop, labelW, thH);
  for (let d = 0; d < days.length; d++) {
    const day = days[d] || {};
    const { x, w } = cols[d];
    ctx.fillStyle = isMergedDay(day) ? '#dddddd' : '#eeeeee';
    ctx.fillRect(x, tableTop, w, thH);
    ctx.fillStyle = '#000000';
    drawFitText(ctx, formatDayRef(day), x + w / 2, tableTop + thH / 2 + 1, w - 12, 27, { bold: true });
  }

  // 行事・連絡行の見出しと中身
  ctx.fillStyle = '#f5f5f5';
  ctx.fillRect(labelX, eventY, labelW, eventH);
  ctx.fillStyle = '#111111';
  if (eventH >= 96) {
    drawFitText(ctx, '行事・', labelX + labelW / 2, eventY + eventH / 2 - 14, labelW - 10, 22, { bold: true });
    drawFitText(ctx, '連絡', labelX + labelW / 2, eventY + eventH / 2 + 14, labelW - 10, 22, { bold: true });
  } else {
    drawFitText(ctx, '行事・連絡', labelX + labelW / 2, eventY + eventH / 2, labelW - 10, 20, { bold: true });
  }
  for (let d = 0; d < days.length; d++) {
    drawEventsCell(ctx, dayPlans[d].evPlan, cols[d].x, eventY, cols[d].w, eventH);
  }

  // 1列目（行の名前と時刻）
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r] || {};
    const y = rowYs[r];
    const h = rowHs[r];
    ctx.fillStyle = row.lesson ? '#ffffff' : '#f5f5f5';
    ctx.fillRect(labelX, y, labelW, h);

    const label = String(row.label ?? '');
    const time = row.time ? String(row.time) : '';
    const isShortNum = /^\d+$/.test(label);
    ctx.fillStyle = '#000000';

    if (time && h >= 58) {
      const labelFs = row.lesson ? (isShortNum ? 34 : 24) : Math.min(22, h * 0.36);
      const timeFs = Math.min(20, h * 0.28);
      drawFitText(ctx, label, labelX + labelW / 2, y + h * 0.42, labelW - 10, labelFs, { bold: true });
      ctx.fillStyle = '#444444';
      drawFitText(ctx, time, labelX + labelW / 2, y + h * 0.74, labelW - 10, timeFs, { bold: false });
    } else if (time) {
      drawFitText(ctx, label, labelX + labelW / 2, y + h * 0.34, labelW - 10, Math.min(20, h * 0.4), { bold: true });
      ctx.fillStyle = '#444444';
      drawFitText(ctx, time, labelX + labelW / 2, y + h * 0.74, labelW - 10, Math.min(16, h * 0.32), { bold: false });
    } else {
      const labelFs = row.lesson ? (isShortNum ? 34 : 24) : Math.min(23, h * 0.48);
      drawFitText(ctx, label, labelX + labelW / 2, y + h / 2 + 0.5, labelW - 10, labelFs, { bold: row.lesson });
    }
  }

  // 各日の中身（休み/narrowは結合、通常日は行ごと）
  for (let d = 0; d < days.length; d++) {
    const day = days[d] || {};
    const { x, w } = cols[d];
    if (isMergedDay(day)) {
      drawMergedDayBody(ctx, day, x, bodyY, w, tableBottom - bodyY);
    } else {
      const cells = Array.isArray(day.cells) ? day.cells : [];
      for (let r = 0; r < rows.length; r++) {
        drawCellBody(ctx, rows[r], cells[r], dayPlans[d].cellPlans[r], x, rowYs[r], w, rowHs[r]);
      }
    }
  }

  // 罫線（結合セルの内側には横線を引かない）
  ctx.strokeStyle = '#333333';
  ctx.lineWidth = 1.5;
  for (let r = 1; r < rows.length; r++) {
    const y = rowYs[r];
    ctx.beginPath();
    ctx.moveTo(labelX, y);
    ctx.lineTo(labelX + labelW, y);
    for (let d = 0; d < days.length; d++) {
      if (isMergedDay(days[d])) continue;
      ctx.moveTo(cols[d].x, y);
      ctx.lineTo(cols[d].x + cols[d].w, y);
    }
    ctx.stroke();
  }

  // 縦罫線
  ctx.beginPath();
  for (let d = 0; d < cols.length; d++) {
    ctx.moveTo(cols[d].x, tableTop);
    ctx.lineTo(cols[d].x, tableBottom);
  }
  ctx.stroke();

  // ヘッダー下・行事行下と外枠は太線で締める
  ctx.strokeStyle = '#000000';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(labelX, eventY);
  ctx.lineTo(labelX + contentW, eventY);
  ctx.moveTo(labelX, bodyY);
  ctx.lineTo(labelX + contentW, bodyY);
  ctx.stroke();
  ctx.strokeRect(labelX, tableTop, contentW, tableH);

  // 表の下の注釈
  if (footer.h > 0) {
    const footerY = tableBottom + FOOTER_GAP;
    drawFooter(ctx, footer, MARGIN, footerY, contentW, Math.max(0, PAGE.h - MARGIN - footerY));
  }

  ctx.restore();
  return footer.rest ?? [];
}

function rgbaToGray4(rgba, w, h, out) {
  const rowBytes = (w + 1) >> 1;
  for (let y = 0; y < h; y++) {
    const rowOff = y * rowBytes;
    const pxRow = y * w * 4;
    for (let x = 0; x < w; x += 2) {
      const i0 = pxRow + x * 4;
      const g0 = (rgba[i0] * 77 + rgba[i0 + 1] * 150 + rgba[i0 + 2] * 29) >> 8;
      const q0 = (g0 * 15 + 128) >> 8;
      let q1 = 15;
      if (x + 1 < w) {
        const i1 = i0 + 4;
        const g1 = (rgba[i1] * 77 + rgba[i1 + 1] * 150 + rgba[i1 + 2] * 29) >> 8;
        q1 = (g1 * 15 + 128) >> 8;
      }
      out[rowOff + (x >> 1)] = (q0 << 4) | q1;
    }
  }
}

async function deflateBytes(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

function createWorkCanvas(w, h) {
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }
  if (typeof OffscreenCanvas !== 'undefined') {
    return new OffscreenCanvas(w, h);
  }
  throw new Error('canvas を作成できる環境ではありません。');
}

export async function buildPdf(count, getWeek, onProgress) {
  if (typeof CompressionStream === 'undefined') {
    throw new Error('このブラウザは CompressionStream に対応していないため PDF を作成できません。');
  }
  if (!Number.isInteger(count) || count < 1) {
    throw new Error('ページ数は 1 以上の整数を指定してください。');
  }

  const canvas = createWorkCanvas(PAGE.w, PAGE.h);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  // 4bit変換バッファを使い回して53ページ生成時のメモリ消費を抑える
  const rawGray = new Uint8Array(((PAGE.w + 1) >> 1) * PAGE.h);
  const compressedImages = [];

  for (let i = 0; i < count; i++) {
    const week = await getWeek(i);
    let lines = restLines(ctx, drawWeek(ctx, week));
    for (;;) {
      const { data } = ctx.getImageData(0, 0, PAGE.w, PAGE.h);
      rgbaToGray4(data, PAGE.w, PAGE.h, rawGray);
      compressedImages.push(await deflateBytes(rawGray));
      if (!lines.length) break;
      lines = drawRest(ctx, week, lines);
    }
    if (onProgress) onProgress(i + 1, count);
    await new Promise(r => setTimeout(r, 0));
  }

  // 続きのページの分、週の数より多くなることがある
  const pages = compressedImages.length;
  const enc = new TextEncoder();
  const parts = [];
  const offsets = [];
  let pos = 0;

  const pushBytes = b => {
    parts.push(b);
    pos += b.byteLength;
  };
  const pushStr = s => pushBytes(enc.encode(s));
  const beginObj = id => {
    offsets[id] = pos;
    pushStr(`${id} 0 obj\n`);
  };

  // PDF 1.4 バイナリヘッダ（2行目の非ASCII 4バイトでバイナリPDFであることを示す）
  pushBytes(new Uint8Array([
    0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a,
    0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a,
  ]));

  const pageIds = [];
  for (let i = 0; i < pages; i++) pageIds.push(`${4 + i * 2} 0 R`);

  beginObj(1);
  pushStr('<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

  beginObj(2);
  pushStr(`<< /Type /Pages /Count ${pages} /Kids [${pageIds.join(' ')}] >>\nendobj\n`);

  // 全ページ共通の描画命令なので1オブジェクトを共有する
  const contentCmd = `q ${MEDIA_W} 0 0 ${MEDIA_H} 0 0 cm /Im0 Do Q`;
  beginObj(3);
  pushStr(`<< /Length ${contentCmd.length} >>\nstream\n${contentCmd}\nendstream\nendobj\n`);

  for (let i = 0; i < pages; i++) {
    const pageId = 4 + i * 2;
    const imgId = pageId + 1;
    const img = compressedImages[i];

    beginObj(pageId);
    pushStr(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${MEDIA_W} ${MEDIA_H}] ` +
      `/Resources << /ProcSet [/PDF /ImageB] /XObject << /Im0 ${imgId} 0 R >> >> ` +
      `/Contents 3 0 R >>\nendobj\n`
    );

    beginObj(imgId);
    pushStr(
      `<< /Type /XObject /Subtype /Image /Width ${PAGE.w} /Height ${PAGE.h} ` +
      `/ColorSpace /DeviceGray /BitsPerComponent 4 /Filter /FlateDecode /Length ${img.byteLength} >>\nstream\n`
    );
    pushBytes(img);
    pushStr('\nendstream\nendobj\n');
  }

  const totalObjs = 4 + pages * 2;
  const xrefPos = pos;
  const xrefLines = [`xref\n0 ${totalObjs}\n0000000000 65535 f \n`];
  for (let id = 1; id < totalObjs; id++) {
    xrefLines.push(`${String(offsets[id]).padStart(10, '0')} 00000 n \n`);
  }
  pushStr(xrefLines.join(''));
  pushStr(`trailer\n<< /Size ${totalObjs} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`);

  return new Blob(parts, { type: 'application/pdf' });
}
