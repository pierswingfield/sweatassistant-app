import { api } from '../api.js';
import { getGymShortName } from '../gym-context.js';
import { nav } from '../nav-controller.js';
import { buildTimetableUrl } from '../url-state.js';
import { escapeHtml } from './cards.js';
import { memberRequest } from './member-features.js';

const timeCopy = {
  weekend: 'You both train on weekends.',
  morning: 'You both train in the morning.',
  lunch: 'You both train at lunchtime.',
  evening: 'You both train in the evening.',
};

export async function mountMemberInsights(page, teamId, memberRef) {
  try {
    const { insights } = await memberRequest(`teams/${encodeURIComponent(teamId)}/members/${encodeURIComponent(memberRef)}/insights`);
    const lines = await Promise.all(insights.map(async insight => {
      if (insight.key === 'shared-focus') return `<li class="tm-li">You both take ${escapeHtml(insight.value)} classes.</li>`;
      if (insight.key === 'shared-time' && timeCopy[insight.value]) return `<li class="tm-li">${timeCopy[insight.value]}</li>`;
      if (insight.key !== 'shared-instructor') return '';
      const { gymId, instructorId } = insight;
      const url = buildTimetableUrl({ gym: [gymId], instructor: [`${gymId}:${instructorId}`] });
      const metadata = await api.getMetadata({ gymId, ttlMs: 300_000, loading: false }).catch(() => null);
      const name = metadata?.instructors?.find(instructor => String(instructor.id) === String(instructorId))?.name;
      const label = name ? `You both book with ${name}` : 'You both book with the same instructor';
      if (!name) return `<li class="tm-li">${escapeHtml(label)} · ${escapeHtml(getGymShortName(gymId))}</li>`;
      return `<li class="tm-li"><a data-instructor-link href="${escapeHtml(url)}"><span class="tm-li-title">${escapeHtml(label)}</span>
        <span class="tm-li-sub">${escapeHtml(getGymShortName(gymId))} timetable</span></a></li>`;
    }));
    if (page.isClosed() || !lines.some(Boolean)) return;
    const card = document.createElement('section');
    card.innerHTML = `<h2 class="tm-group-title">In common</h2><ul class="tm-list tm-plain">${lines.join('')}</ul>`;
    page.body.querySelector('.tm-profile-head').after(card);
    card.querySelector('[data-instructor-link]')?.addEventListener('click', event => {
      if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      const url = event.currentTarget.getAttribute('href');
      page.closeThen(async () => {
        // Store the return target on the source route, where Back can reopen fresh Team data.
        nav.replaceUrl(null, { teamReturnMember: { teamId, memberRef } });
        await nav.pushRoute({ key: `team-instructor:${url}`, url, extra: { manualFilter: true } });
        window.switchTab?.('class-timetable', { history: 'none' });
      });
    });
  } catch (_) {
    // Optional insights must not disrupt the existing member profile.
  }
}
