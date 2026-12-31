import enAccount from './locales/en/account.json';
import enAuth from './locales/en/auth.json';
import enBacklog from './locales/en/backlog.json';
import enBoard from './locales/en/board.json';
import enCheckIns from './locales/en/checkIns.json';
import enCommon from './locales/en/common.json';
import enErrors from './locales/en/errors.json';
import enHotkeys from './locales/en/hotkeys.json';
import enIssue from './locales/en/issue.json';
import enInvitations from './locales/en/invitations.json';
import enNotifications from './locales/en/notifications.json';
import enOrganizations from './locales/en/organizations.json';
import enPalette from './locales/en/palette.json';
import enProfile from './locales/en/profile.json';
import enProjects from './locales/en/projects.json';
import enPulse from './locales/en/pulse.json';
import enReports from './locales/en/reports.json';
import enRetro from './locales/en/retro.json';
import enSecurity from './locales/en/security.json';
import enSprints from './locales/en/sprints.json';
import ruAccount from './locales/ru/account.json';
import ruAuth from './locales/ru/auth.json';
import ruBacklog from './locales/ru/backlog.json';
import ruBoard from './locales/ru/board.json';
import ruCheckIns from './locales/ru/checkIns.json';
import ruCommon from './locales/ru/common.json';
import ruErrors from './locales/ru/errors.json';
import ruHotkeys from './locales/ru/hotkeys.json';
import ruIssue from './locales/ru/issue.json';
import ruInvitations from './locales/ru/invitations.json';
import ruNotifications from './locales/ru/notifications.json';
import ruOrganizations from './locales/ru/organizations.json';
import ruPalette from './locales/ru/palette.json';
import ruProfile from './locales/ru/profile.json';
import ruProjects from './locales/ru/projects.json';
import ruPulse from './locales/ru/pulse.json';
import ruReports from './locales/ru/reports.json';
import ruRetro from './locales/ru/retro.json';
import ruSecurity from './locales/ru/security.json';
import ruSprints from './locales/ru/sprints.json';

/** All dictionaries by language and namespace. They are bundled statically, there are few of them. */
export const resources = {
  ru: {
    common: ruCommon,
    account: ruAccount,
    auth: ruAuth,
    profile: ruProfile,
    security: ruSecurity,
    errors: ruErrors,
    hotkeys: ruHotkeys,
    organizations: ruOrganizations,
    palette: ruPalette,
    notifications: ruNotifications,
    invitations: ruInvitations,
    projects: ruProjects,
    backlog: ruBacklog,
    board: ruBoard,
    issue: ruIssue,
    sprints: ruSprints,
    checkIns: ruCheckIns,
    pulse: ruPulse,
    reports: ruReports,
    retro: ruRetro,
  },
  en: {
    common: enCommon,
    account: enAccount,
    auth: enAuth,
    profile: enProfile,
    security: enSecurity,
    errors: enErrors,
    hotkeys: enHotkeys,
    organizations: enOrganizations,
    palette: enPalette,
    notifications: enNotifications,
    invitations: enInvitations,
    projects: enProjects,
    backlog: enBacklog,
    board: enBoard,
    issue: enIssue,
    sprints: enSprints,
    checkIns: enCheckIns,
    pulse: enPulse,
    reports: enReports,
    retro: enRetro,
  },
} as const;
