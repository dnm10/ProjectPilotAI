const { describe, it, afterEach } = require('node:test');
const assert = require('node:assert');

const DashboardModel = require('../models/dashboardModel');
const DashboardService = require('../services/dashboardService');
const RiskService = require('../services/riskService');

const NOW = new Date(2026, 8, 20, 12);
const sprint = (name, status, start_date, end_date) => ({ name, status, start_date, end_date });
const pick = (sprints) => DashboardModel.pickCurrentSprint(sprints, NOW)?.name ?? null;

describe('Dashboard - current sprint', () => {
  it('shows a new sprint running today over an older active one', () => {
    assert.strictEqual(
      pick([
        sprint('New', 'planned', '2026-09-20', '2026-09-30'),
        sprint('Old', 'active', '2026-09-10', '2026-09-24'),
      ]),
      'New'
    );
  });

  it('keeps the active sprint while the new one has not started', () => {
    assert.strictEqual(
      pick([
        sprint('Next', 'planned', '2026-09-25', '2026-10-05'),
        sprint('Old', 'active', '2026-09-10', '2026-09-24'),
      ]),
      'Old'
    );
  });

  it('includes the first and last day, and skips completed sprints', () => {
    assert.strictEqual(
      pick([
        sprint('Closed', 'completed', '2026-09-10', '2026-09-30'),
        sprint('Last day', 'planned', '2026-09-10', '2026-09-20'),
      ]),
      'Last day'
    );
  });

  it('ignores an active sprint that has ended and falls back to the newest', () => {
    assert.strictEqual(
      pick([
        sprint('Next', 'planned', '2026-09-25', '2026-10-05'),
        sprint('Ended', 'active', '2026-09-01', '2026-09-10'),
      ]),
      'Next'
    );
    assert.strictEqual(pick([]), null);
    assert.strictEqual(pick(null), null);
  });
});

describe('Dashboard - stats and top risks', () => {
  const originals = {
    sprint: DashboardModel.getSprintAndTickets,
    notifications: DashboardModel.getRecentNotifications,
    risks: RiskService.getTeamRisks,
  };

  afterEach(() => {
    DashboardModel.getSprintAndTickets = originals.sprint;
    DashboardModel.getRecentNotifications = originals.notifications;
    RiskService.getTeamRisks = originals.risks;
  });

  it('does not count finished tickets as high risk', async () => {
    DashboardModel.getRecentNotifications = async () => [];
    DashboardModel.getSprintAndTickets = async () => ({
      sprint: null,
      tickets: [
        { status: 'done', priority: 'critical' },
        { status: 'done', priority: 'high' },
        { status: 'todo', priority: 'high' },
        { status: 'todo', priority: 'medium' },
      ],
    });
    const stats = await DashboardService.getStats('team-1');
    assert.strictEqual(stats.highRiskCount, 1);
  });

  it('sends the real id and type so top risks can be linked', async () => {
    RiskService.getTeamRisks = async () => [
      { id: 'TICK-AB12', raw_id: 'uuid-1', entity_type: 'ticket', title: 'T', risk_score: 50 },
    ];
    const [risk] = await DashboardService.getTopRisks('team-1');
    assert.strictEqual(risk.rawId, 'uuid-1');
    assert.strictEqual(risk.entityType, 'ticket');
  });
});
