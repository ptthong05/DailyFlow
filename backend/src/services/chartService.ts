import fs from 'node:fs';
import { Resvg } from '@resvg/resvg-js';
import { getDb } from '../db/database.js';

const CANDIDATE_FONT_FILES = [
  'C:\\Windows\\Fonts\\segoeui.ttf',
  'C:\\Windows\\Fonts\\segoeuib.ttf',
  'C:\\Windows\\Fonts\\seguiemj.ttf',
  'C:\\Windows\\Fonts\\arial.ttf',
  'C:\\Windows\\Fonts\\arialbd.ttf',
  '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
  '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
];
const RESOLVED_FONT_FILES = CANDIDATE_FONT_FILES.filter((p) => fs.existsSync(p));

function esc(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function truncate(text: string, maxLen: number): string {
  if (text.length <= maxLen) return text;
  return `${text.slice(0, maxLen - 1)}…`;
}

function svgToPng(svg: string): Buffer {
  const resvg = new Resvg(svg, {
    fitTo: { mode: 'width', value: 840 },
    font:
      RESOLVED_FONT_FILES.length > 0
        ? {
            fontFiles: RESOLVED_FONT_FILES,
            loadSystemFonts: false,
            defaultFontFamily: 'Segoe UI',
          }
        : {
            loadSystemFonts: true,
            defaultFontFamily: 'Segoe UI',
          },
  });
  return Buffer.from(resvg.render().asPng());
}

function getTodayDateStr(tz = 'Asia/Ho_Chi_Minh'): string {
  return new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone: tz,
  }).format(new Date());
}

async function getUserTodayStats(userId: string) {
  const db = getDb();
  const settings = await db
    .prepare('SELECT timezone FROM user_settings WHERE user_id = ?')
    .get<{ timezone?: string }>(userId);
  const tz = settings?.timezone || 'Asia/Ho_Chi_Minh';
  const todayStr = getTodayDateStr(tz);

  const now = new Date();
  const winStart = new Date(now.getTime() - 36 * 3600_000).toISOString();
  const winEnd = new Date(now.getTime() + 36 * 3600_000).toISOString();

  const rows = await db
    .prepare(
      `SELECT o.start_at, o.status
       FROM schedule_occurrences o
       JOIN schedules s ON s.id = o.schedule_id
       WHERE s.user_id = ? AND s.deleted_at IS NULL AND o.status != 'CANCELLED'
         AND o.start_at >= ? AND o.start_at <= ?`
    )
    .all<{ start_at: string; status: string }>(userId, winStart, winEnd);

  const todayRows = rows.filter((r) => {
    const d = new Intl.DateTimeFormat('en-CA', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      timeZone: tz,
    }).format(new Date(r.start_at));
    return d === todayStr;
  });

  const total = todayRows.length;
  const completed = todayRows.filter((r) => r.status === 'COMPLETED').length;
  const overdue = todayRows.filter((r) => r.status === 'OVERDUE').length;
  const pending = Math.max(0, total - completed - overdue);
  const pct = total > 0 ? Math.round((completed / total) * 100) : 0;
  return { total, completed, pending, overdue, pct, todayStr, tz };
}

async function getHabitWeekSeries(habitId: string, tz = 'Asia/Ho_Chi_Minh') {
  const db = getDb();
  const logs = await db
    .prepare('SELECT log_date FROM habit_logs WHERE habit_id = ? ORDER BY log_date DESC LIMIT 30')
    .all<{ log_date: string }>(habitId);
  const logSet = new Set(logs.map((l) => l.log_date));
  const dayNames = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
  const series: Array<{ label: string; done: boolean; isToday: boolean }> = [];

  for (let offset = -6; offset <= 0; offset++) {
    const d = new Date(Date.now() + offset * 86400_000);
    const dStr = new Intl.DateTimeFormat('en-CA', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      timeZone: tz,
    }).format(d);
    const label = dayNames[d.getDay()];
    series.push({ label, done: logSet.has(dStr), isToday: offset === 0 });
  }
  return { series, streak: logs.length };
}

export async function renderScheduleReminderChart(params: {
  userId: string;
  taskTitle: string;
  timeRange: string;
  leadText: string;
}): Promise<Buffer> {
  const stats = await getUserTodayStats(params.userId);
  const maxVal = Math.max(1, stats.total, stats.completed, stats.pending, stats.overdue);

  const bars = [
    { label: 'Tổng việc', value: stats.total, color: '#8B5CF6', track: '#EDE9FE' },
    { label: 'Hoàn thành', value: stats.completed, color: '#22C55E', track: '#DCFCE7' },
    { label: 'Đang chờ', value: stats.pending, color: '#6366F1', track: '#E0E7FF' },
    { label: 'Quá hạn', value: stats.overdue, color: '#EF4444', track: '#FEE2E2' },
  ];

  const barChartH = 148;
  const barSvg = bars
    .map((b, idx) => {
      const x = 68 + idx * 116;
      const h = b.value > 0 ? Math.max(18, Math.round((b.value / maxVal) * barChartH)) : 8;
      const y = 340 - h;
      return `
        <rect x="${x}" y="${340 - barChartH}" width="56" height="${barChartH}" rx="14" fill="${b.track}" />
        <rect x="${x}" y="${y}" width="56" height="${h}" rx="14" fill="${b.color}" />
        <text x="${x + 28}" y="${y - 10}" text-anchor="middle" font-size="18" font-weight="800" fill="#1E293B">${b.value}</text>
        <text x="${x + 28}" y="368" text-anchor="middle" font-size="13" font-weight="600" fill="#64748B">${esc(b.label)}</text>
      `;
    })
    .join('');

  const r = 56;
  const circ = 2 * Math.PI * r;
  const dashOffset = circ - (stats.pct / 100) * circ;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="840" height="440" viewBox="0 0 840 440">
    <defs>
      <linearGradient id="bgGrad" x1="0" y1="0" x2="840" y2="440" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="#F5F3FF"/>
        <stop offset="100%" stop-color="#EEF2FF"/>
      </linearGradient>
      <linearGradient id="headGrad" x1="0" y1="0" x2="840" y2="0" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="#7C3AED"/>
        <stop offset="100%" stop-color="#4F46E5"/>
      </linearGradient>
    </defs>
    <rect width="840" height="440" rx="28" fill="url(#bgGrad)"/>
    <rect x="24" y="20" width="792" height="400" rx="24" fill="#FFFFFF" stroke="#DDD6FE" stroke-width="1.5"/>
    <rect x="24" y="20" width="792" height="112" rx="24" fill="url(#headGrad)"/>
    <rect x="24" y="100" width="792" height="32" fill="url(#headGrad)"/>

    <text x="52" y="56" font-size="15" font-weight="700" fill="#DDD6FE">DAILYFLOW • NHẮC NHỞ LỊCH TRÌNH</text>
    <text x="52" y="92" font-size="26" font-weight="800" fill="#FFFFFF">${esc(truncate(params.taskTitle, 36))}</text>
    <text x="52" y="118" font-size="15" font-weight="600" fill="#E0E7FF">${esc(params.timeRange)}  •  ${esc(params.leadText)}</text>

    <text x="64" y="168" font-size="15" font-weight="700" fill="#334155">Thống kê công việc hôm nay (Biểu đồ cột)</text>
    ${barSvg}

    <rect x="556" y="160" width="232" height="232" rx="22" fill="#F8FAFC" stroke="#E2E8F0" stroke-width="1"/>
    <text x="672" y="192" text-anchor="middle" font-size="14" font-weight="700" fill="#475569">Tiến độ hôm nay</text>
    <g transform="translate(672, 276) rotate(-90)">
      <circle cx="0" cy="0" r="${r}" fill="none" stroke="#E2E8F0" stroke-width="14"/>
      <circle cx="0" cy="0" r="${r}" fill="none" stroke="#22C55E" stroke-width="14" stroke-linecap="round" stroke-dasharray="${circ.toFixed(2)}" stroke-dashoffset="${dashOffset.toFixed(2)}"/>
    </g>
    <text x="672" y="282" text-anchor="middle" font-size="28" font-weight="800" fill="#0F172A">${stats.pct}%</text>
    <text x="672" y="306" text-anchor="middle" font-size="12" font-weight="600" fill="#64748B">Hoàn thành</text>
    <text x="672" y="368" text-anchor="middle" font-size="13" font-weight="600" fill="#475569">${stats.completed}/${stats.total} công việc</text>
  </svg>`;

  return svgToPng(svg);
}

export async function renderHabitReminderChart(params: {
  habitId: string;
  habitName: string;
  habitTime: string;
  leadText: string;
  tz?: string;
}): Promise<Buffer> {
  const { series, streak } = await getHabitWeekSeries(params.habitId, params.tz || 'Asia/Ho_Chi_Minh');

  const barsSvg = series
    .map((item, idx) => {
      const x = 68 + idx * 72;
      const h = item.done ? 132 : 34;
      const y = 342 - h;
      const fill = item.done ? '#22C55E' : item.isToday ? '#8B5CF6' : '#E2E8F0';
      const labelColor = item.isToday ? '#6D28D9' : '#64748B';
      return `
        <rect x="${x}" y="210" width="44" height="132" rx="12" fill="#F1F5F9"/>
        <rect x="${x}" y="${y}" width="44" height="${h}" rx="12" fill="${fill}"/>
        <text x="${x + 22}" y="${y - 8}" text-anchor="middle" font-size="13" font-weight="700" fill="#334155">${item.done ? 'Xong' : item.isToday ? 'Nay' : '—'}</text>
        <text x="${x + 22}" y="368" text-anchor="middle" font-size="13" font-weight="700" fill="${labelColor}">${item.label}</text>
      `;
    })
    .join('');

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="840" height="440" viewBox="0 0 840 440">
    <defs>
      <linearGradient id="bgGrad" x1="0" y1="0" x2="840" y2="440" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="#FFFBEB"/>
        <stop offset="100%" stop-color="#F5F3FF"/>
      </linearGradient>
      <linearGradient id="headGrad" x1="0" y1="0" x2="840" y2="0" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="#7C3AED"/>
        <stop offset="100%" stop-color="#EC4899"/>
      </linearGradient>
    </defs>
    <rect width="840" height="440" rx="28" fill="url(#bgGrad)"/>
    <rect x="24" y="20" width="792" height="400" rx="24" fill="#FFFFFF" stroke="#E9D5FF" stroke-width="1.5"/>
    <rect x="24" y="20" width="792" height="112" rx="24" fill="url(#headGrad)"/>
    <rect x="24" y="100" width="792" height="32" fill="url(#headGrad)"/>

    <text x="52" y="56" font-size="15" font-weight="700" fill="#FCE7F3">DAILYFLOW • NHẮC NHỞ THÓI QUEN HẰNG NGÀY</text>
    <text x="52" y="92" font-size="26" font-weight="800" fill="#FFFFFF">${esc(truncate(params.habitName, 36))}</text>
    <text x="52" y="118" font-size="15" font-weight="600" fill="#FDF2F8">Khung giờ ${esc(params.habitTime)}  •  ${esc(params.leadText)}</text>

    <text x="68" y="172" font-size="15" font-weight="700" fill="#334155">Biểu đồ thực hiện 7 ngày gần nhất</text>
    ${barsSvg}

    <rect x="580" y="168" width="208" height="218" rx="22" fill="#FFF7ED" stroke="#FED7AA" stroke-width="1.5"/>
    <text x="684" y="206" text-anchor="middle" font-size="14" font-weight="700" fill="#9A3412">Chuỗi thực hiện</text>
    <text x="684" y="282" text-anchor="middle" font-size="56" font-weight="800" fill="#EA580C">${streak}</text>
    <text x="684" y="316" text-anchor="middle" font-size="16" font-weight="700" fill="#9A3412">ngày</text>
    <text x="684" y="356" text-anchor="middle" font-size="12" font-weight="600" fill="#C2410C">Duy trì thói quen mỗi ngày</text>
  </svg>`;

  return svgToPng(svg);
}

export function renderDailySummaryChart(params: {
  dateFormatted: string;
  displayName: string;
  total: number;
  completed: number;
  incomplete: number;
  completionRate: number;
}): Buffer {
  const incompleteRate = params.total > 0 ? 100 - params.completionRate : 0;
  const r = 74;
  const circ = 2 * Math.PI * r;
  const dashOffset = circ - (params.completionRate / 100) * circ;
  const maxVal = Math.max(1, params.total, params.completed, params.incomplete);

  const compBarH = params.completed > 0 ? Math.max(16, Math.round((params.completed / maxVal) * 140)) : 8;
  const incBarH = params.incomplete > 0 ? Math.max(16, Math.round((params.incomplete / maxVal) * 140)) : 8;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="840" height="440" viewBox="0 0 840 440">
    <defs>
      <linearGradient id="bgGrad" x1="0" y1="0" x2="840" y2="440" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="#F5F3FF"/>
        <stop offset="100%" stop-color="#ECFDF5"/>
      </linearGradient>
      <linearGradient id="headGrad" x1="0" y1="0" x2="840" y2="0" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="#6D28D9"/>
        <stop offset="100%" stop-color="#4F46E5"/>
      </linearGradient>
    </defs>
    <rect width="840" height="440" rx="28" fill="url(#bgGrad)"/>
    <rect x="24" y="20" width="792" height="400" rx="24" fill="#FFFFFF" stroke="#DDD6FE" stroke-width="1.5"/>
    <rect x="24" y="20" width="792" height="96" rx="24" fill="url(#headGrad)"/>
    <rect x="24" y="88" width="792" height="28" fill="url(#headGrad)"/>

    <text x="52" y="58" font-size="22" font-weight="800" fill="#FFFFFF">TỔNG KẾT NGÀY ${esc(params.dateFormatted)}</text>
    <text x="52" y="88" font-size="14" font-weight="600" fill="#E0E7FF">Chào ${esc(truncate(params.displayName, 24))}! Đây là biểu đồ kết quả làm việc hôm nay.</text>

    <!-- Left Donut Chart -->
    <g transform="translate(175, 250) rotate(-90)">
      <circle cx="0" cy="0" r="${r}" fill="none" stroke="#FDA4AF" stroke-width="20"/>
      <circle cx="0" cy="0" r="${r}" fill="none" stroke="#22C55E" stroke-width="20" stroke-linecap="round" stroke-dasharray="${circ.toFixed(2)}" stroke-dashoffset="${dashOffset.toFixed(2)}"/>
    </g>
    <text x="175" y="252" text-anchor="middle" font-size="36" font-weight="800" fill="#0F172A">${params.completionRate}%</text>
    <text x="175" y="278" text-anchor="middle" font-size="13" font-weight="600" fill="#64748B">Hoàn thành</text>
    <circle cx="72" cy="364" r="6" fill="#22C55E"/>
    <text x="86" y="369" font-size="13" font-weight="600" fill="#334155">Hoàn thành: ${params.completionRate}%</text>
    <circle cx="234" cy="364" r="6" fill="#FB7185"/>
    <text x="248" y="369" font-size="13" font-weight="600" fill="#334155">Còn lại: ${incompleteRate}%</text>

    <!-- Middle Bar Chart -->
    <text x="415" y="158" font-size="14" font-weight="700" fill="#475569">So sánh công việc</text>
    <rect x="420" y="188" width="52" height="140" rx="12" fill="#DCFCE7"/>
    <rect x="420" y="${328 - compBarH}" width="52" height="${compBarH}" rx="12" fill="#22C55E"/>
    <text x="446" y="${320 - compBarH}" text-anchor="middle" font-size="16" font-weight="800" fill="#15803D">${params.completed}</text>
    <text x="446" y="352" text-anchor="middle" font-size="12" font-weight="600" fill="#64748B">Xong</text>

    <rect x="502" y="188" width="52" height="140" rx="12" fill="#FFE4E6"/>
    <rect x="502" y="${328 - incBarH}" width="52" height="${incBarH}" rx="12" fill="#FB7185"/>
    <text x="528" y="${320 - incBarH}" text-anchor="middle" font-size="16" font-weight="800" fill="#BE123C">${params.incomplete}</text>
    <text x="528" y="352" text-anchor="middle" font-size="12" font-weight="600" fill="#64748B">Chưa xong</text>

    <!-- Right KPI Summary Boxes -->
    <rect x="606" y="152" width="180" height="70" rx="16" fill="#F5F3FF"/>
    <text x="624" y="178" font-size="12" font-weight="600" fill="#6D28D9">Tổng công việc</text>
    <text x="624" y="208" font-size="24" font-weight="800" fill="#1E293B">${params.total}</text>

    <rect x="606" y="234" width="180" height="70" rx="16" fill="#ECFDF5"/>
    <text x="624" y="260" font-size="12" font-weight="600" fill="#15803D">Đã hoàn thành</text>
    <text x="624" y="290" font-size="24" font-weight="800" fill="#16A34A">${params.completed}</text>

    <rect x="606" y="316" width="180" height="70" rx="16" fill="#FFF1F2"/>
    <text x="624" y="342" font-size="12" font-weight="600" fill="#BE123C">Chưa hoàn thành</text>
    <text x="624" y="372" font-size="24" font-weight="800" fill="#E11D48">${params.incomplete}</text>
  </svg>`;

  return svgToPng(svg);
}

export function renderGoalSummaryChart(params: {
  periodTitle: string;
  rangeLabel: string;
  goalTitle: string;
  pct: number;
  statusLabel: string;
  targetStr: string;
  actualStr: string;
  remainingStr: string;
}): Buffer {
  const r = 78;
  const circ = 2 * Math.PI * r;
  const dashOffset = circ - (params.pct / 100) * circ;
  const isAchieved = params.pct >= 100;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="840" height="440" viewBox="0 0 840 440">
    <defs>
      <linearGradient id="bgGrad" x1="0" y1="0" x2="840" y2="440" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="#F5F3FF"/>
        <stop offset="100%" stop-color="#ECFDF5"/>
      </linearGradient>
      <linearGradient id="headGrad" x1="0" y1="0" x2="840" y2="0" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="#7C3AED"/>
        <stop offset="100%" stop-color="#4F46E5"/>
      </linearGradient>
    </defs>
    <rect width="840" height="440" rx="28" fill="url(#bgGrad)"/>
    <rect x="24" y="20" width="792" height="400" rx="24" fill="#FFFFFF" stroke="#DDD6FE" stroke-width="1.5"/>
    <rect x="24" y="20" width="792" height="106" rx="24" fill="url(#headGrad)"/>
    <rect x="24" y="96" width="792" height="30" fill="url(#headGrad)"/>

    <text x="52" y="56" font-size="20" font-weight="800" fill="#FFFFFF">${esc(params.periodTitle.replace('📊 ', ''))}</text>
    <text x="52" y="84" font-size="14" font-weight="600" fill="#DDD6FE">${esc(params.rangeLabel)}</text>
    <text x="52" y="110" font-size="17" font-weight="700" fill="#FFFFFF">Mục tiêu: ${esc(truncate(params.goalTitle, 40))}</text>

    <!-- Donut Chart -->
    <g transform="translate(220, 252) rotate(-90)">
      <circle cx="0" cy="0" r="${r}" fill="none" stroke="#FDA4AF" stroke-width="22"/>
      <circle cx="0" cy="0" r="${r}" fill="none" stroke="#22C55E" stroke-width="22" stroke-linecap="round" stroke-dasharray="${circ.toFixed(2)}" stroke-dashoffset="${dashOffset.toFixed(2)}"/>
    </g>
    <text x="220" y="256" text-anchor="middle" font-size="38" font-weight="800" fill="#0F172A">${params.pct}%</text>
    <text x="220" y="280" text-anchor="middle" font-size="13" font-weight="600" fill="#64748B">Tiến độ</text>
    <rect x="80" y="358" width="280" height="32" rx="16" fill="${isAchieved ? '#DCFCE7' : '#FEF3C7'}"/>
    <text x="220" y="379" text-anchor="middle" font-size="13" font-weight="700" fill="${isAchieved ? '#15803D' : '#B45309'}">${esc(truncate(params.statusLabel, 34))}</text>

    <!-- KPI Cards -->
    <rect x="420" y="156" width="356" height="72" rx="18" fill="#F8FAFC" stroke="#E2E8F0"/>
    <text x="444" y="186" font-size="13" font-weight="600" fill="#64748B">Mục tiêu đặt ra</text>
    <text x="752" y="202" text-anchor="end" font-size="24" font-weight="800" fill="#0F172A">${esc(params.targetStr)}</text>

    <rect x="420" y="242" width="356" height="72" rx="18" fill="#ECFDF5" stroke="#BBF7D0"/>
    <text x="444" y="272" font-size="13" font-weight="600" fill="#15803D">Đã thực hiện</text>
    <text x="752" y="288" text-anchor="end" font-size="24" font-weight="800" fill="#16A34A">${esc(params.actualStr)}</text>

    <rect x="420" y="328" width="356" height="72" rx="18" fill="#FFF1F2" stroke="#FECDD3"/>
    <text x="444" y="358" font-size="13" font-weight="600" fill="#BE123C">Còn thiếu</text>
    <text x="752" y="374" text-anchor="end" font-size="24" font-weight="800" fill="#E11D48">${esc(params.remainingStr)}</text>
  </svg>`;

  return svgToPng(svg);
}

export async function renderOverviewChart(params: {
  userId: string;
  headline: string;
  subtitle: string;
}): Promise<Buffer> {
  const stats = await getUserTodayStats(params.userId);
  return renderDailySummaryChart({
    dateFormatted: stats.todayStr.split('-').reverse().join('/'),
    displayName: truncate(params.headline, 24),
    total: stats.total,
    completed: stats.completed,
    incomplete: stats.pending + stats.overdue,
    completionRate: stats.pct,
  });
}
