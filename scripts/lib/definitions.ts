import path from "node:path";
import { fixtureDir, type Viewport } from "./common.js";

export type Mutation = {
  id: string;
  bugType: string;
  repo: "synth-dashboard" | "synth-kanban";
  route: string;
  viewport: Viewport;
  file: string;
  find: string;
  replace: string;
  title: string;
  issue: string;
  failToPass: string;
  passToPass: string[];
  maxDiffRatio?: number;
};

const mobile = { width: 390, height: 844 };
const tablet = { width: 768, height: 900 };
const desktop = { width: 1365, height: 900 };

const dashboardStyles = "src/styles.css";
const kanbanStyles = "src/styles.css";

export const mutations: Mutation[] = [
  {
    id: "dashboard.mobile-metrics",
    bugType: "mobile_responsive_layout_broken",
    repo: "synth-dashboard",
    route: "/dashboard/overview",
    viewport: mobile,
    file: dashboardStyles,
    find: "  .metrics-grid {\n    grid-template-columns: 1fr;\n  }",
    replace:
      "  .metrics-grid {\n    grid-template-columns: repeat(3, minmax(220px, 1fr));\n  }",
    title: "Dashboard metric cards overflow on mobile",
    issue:
      "On the mobile dashboard overview, the metric cards should stack vertically. They now remain in a three-column row and overflow horizontally.",
    failToPass: "visual:dashboard-overview-mobile",
    passToPass: ["build", "unit", "visual:dashboard-overview-desktop"],
    maxDiffRatio: 0.01
  },
  {
    id: "dashboard.customer-name-overflow",
    bugType: "text_overflow",
    repo: "synth-dashboard",
    route: "/dashboard/customers",
    viewport: { width: 390, height: 1400 },
    file: dashboardStyles,
    find:
      ".customer-name {\n  display: block;\n  min-width: 0;\n  overflow: hidden;\n  text-overflow: ellipsis;\n  white-space: nowrap;\n}",
    replace:
      ".customer-name {\n  display: block;\n  width: 44px;\n  min-width: 0;\n  overflow: hidden;\n  text-overflow: clip;\n  white-space: nowrap;\n}",
    title: "Long customer names are clipped to an unreadable width",
    issue:
      "The customer account column should preserve enough width to identify each account. Long names are now clipped to only a few characters on narrow screens.",
    failToPass: "visual:customers-mobile",
    passToPass: ["build", "unit", "visual:customers-desktop"]
  },
  {
    id: "dashboard.disabled-button-style",
    bugType: "button_disabled_state_style_wrong",
    repo: "synth-dashboard",
    route: "/dashboard/billing",
    viewport: desktop,
    file: dashboardStyles,
    find:
      ".button[disabled] {\n  opacity: 0.45;\n  cursor: not-allowed;\n  background: #9aa8bd;\n}",
    replace:
      ".button[disabled] {\n  opacity: 1;\n  cursor: pointer;\n  background: #2563eb;\n}",
    title: "Disabled billing export button looks active",
    issue:
      "The disabled Export button in Billing should be visually muted and use a disabled cursor. It now looks like an enabled primary button.",
    failToPass: "visual:billing-disabled-button",
    passToPass: ["build", "unit", "visual:dashboard-overview-desktop"]
  },
  {
    id: "dashboard.modal-z-index",
    bugType: "modal_z_index_backdrop_bug",
    repo: "synth-dashboard",
    route: "/dashboard/customers?modal=invite",
    viewport: tablet,
    file: dashboardStyles,
    find:
      ".modal-backdrop {\n  position: fixed;\n  inset: 0;\n  z-index: 30;",
    replace:
      ".modal-backdrop {\n  position: fixed;\n  inset: 0;\n  z-index: -1;",
    title: "Invite modal appears behind its backdrop",
    issue:
      "The invite dialog should sit above the dimmed backdrop. The modal content is now hidden behind the overlay.",
    failToPass: "visual:invite-modal-layering",
    passToPass: ["build", "unit", "visual:customers-desktop"]
  },
  {
    id: "dashboard.status-color",
    bugType: "wrong_color_token_for_status_state",
    repo: "synth-dashboard",
    route: "/dashboard/customers",
    viewport: desktop,
    file: dashboardStyles,
    find: ".status-ok {\n  background: #dcfce7;\n  color: #166534;\n}",
    replace: ".status-ok {\n  background: #fee2e2;\n  color: #991b1b;\n}",
    title: "Healthy customer status uses danger colors",
    issue:
      "Healthy status pills should use the success color token. They now render with the same red treatment as dangerous statuses.",
    failToPass: "visual:customer-status-color",
    passToPass: ["build", "unit", "visual:billing-desktop"],
    maxDiffRatio: 0.004
  },
  {
    id: "dashboard-table-alignment",
    bugType: "table_card_alignment_bug",
    repo: "synth-dashboard",
    route: "/dashboard/customers",
    viewport: desktop,
    file: dashboardStyles,
    find:
      ".customers-table th,\n.customers-table td {\n  border-top: 1px solid #e7edf5;\n  padding: 12px 10px;\n  text-align: left;\n  vertical-align: middle;\n}",
    replace:
      ".customers-table th,\n.customers-table td {\n  border-top: 1px solid #e7edf5;\n  padding: 12px 2px;\n  text-align: center;\n  vertical-align: top;\n}",
    title: "Customer table cells are misaligned",
    issue:
      "Customer table headers and cells should be left aligned with comfortable padding. The current layout is cramped and vertically inconsistent.",
    failToPass: "visual:customers-table-alignment",
    passToPass: ["build", "unit", "visual:dashboard-overview-desktop"]
  },
  {
    id: "kanban.mobile-columns",
    bugType: "mobile_responsive_layout_broken",
    repo: "synth-kanban",
    route: "/board",
    viewport: mobile,
    file: kanbanStyles,
    find: "  .board-grid {\n    grid-template-columns: 1fr;\n  }",
    replace:
      "  .board-grid {\n    grid-template-columns: repeat(3, minmax(220px, 1fr));\n  }",
    title: "Kanban columns overflow on mobile",
    issue:
      "Kanban lanes should stack on narrow screens. The board now keeps three columns and forces horizontal overflow.",
    failToPass: "visual:kanban-mobile-columns",
    passToPass: ["build", "unit", "visual:kanban-desktop"],
    maxDiffRatio: 0.01
  },
  {
    id: "kanban.card-title-overflow",
    bugType: "text_overflow",
    repo: "synth-kanban",
    route: "/board",
    viewport: tablet,
    file: kanbanStyles,
    find:
      ".card-title {\n  display: block;\n  min-width: 0;\n  overflow: hidden;\n  text-overflow: ellipsis;\n  white-space: nowrap;\n}",
    replace:
      ".card-title {\n  display: block;\n  width: 56px;\n  min-width: 0;\n  overflow: hidden;\n  text-overflow: clip;\n  white-space: nowrap;\n}",
    title: "Long kanban card titles are clipped too aggressively",
    issue:
      "Card titles should stay readable inside each task card. They are now clipped to a tiny width, hiding most of the title.",
    failToPass: "visual:kanban-card-title-overflow",
    passToPass: ["build", "unit", "visual:kanban-mobile"]
  },
  {
    id: "kanban.active-filter-color",
    bugType: "wrong_color_token_for_status_state",
    repo: "synth-kanban",
    route: "/board/filters",
    viewport: desktop,
    file: kanbanStyles,
    find: ".filter-chip.active {\n  background: #0f766e;\n  color: #ffffff;\n}",
    replace: ".filter-chip.active {\n  background: #e8ddd0;\n  color: #4b5563;\n}",
    title: "Active kanban filter is not visually selected",
    issue:
      "The active filter should use the selected accent color. It now looks identical to inactive filters.",
    failToPass: "visual:kanban-active-filter",
    passToPass: ["build", "unit", "visual:kanban-board"]
  },
  {
    id: "kanban.empty-state-hidden",
    bugType: "hidden_error_message_validation_message_bug",
    repo: "synth-kanban",
    route: "/board/empty",
    viewport: desktop,
    file: kanbanStyles,
    find:
      ".empty-state {\n  display: grid;\n  min-height: 360px;\n  place-items: center;\n  text-align: center;\n  padding: 34px;\n}",
    replace:
      ".empty-state {\n  display: none;\n  min-height: 360px;\n  place-items: center;\n  text-align: center;\n  padding: 34px;\n}",
    title: "Empty board message is hidden",
    issue:
      "The empty board route should show a centered empty state with a create action. The empty state is currently hidden.",
    failToPass: "visual:kanban-empty-state",
    passToPass: ["build", "unit", "visual:kanban-board"]
  },
  {
    id: "kanban.dialog-layering",
    bugType: "modal_z_index_backdrop_bug",
    repo: "synth-kanban",
    route: "/board?dialog=settings",
    viewport: tablet,
    file: kanbanStyles,
    find: ".dialog-backdrop {\n  position: fixed;\n  inset: 0;\n  z-index: 30;",
    replace: ".dialog-backdrop {\n  position: fixed;\n  inset: 0;\n  z-index: -1;",
    title: "Board settings dialog is not visible above the page",
    issue:
      "The settings dialog should appear above the board with a dim backdrop. The overlay is now layered behind the page.",
    failToPass: "visual:kanban-dialog-layering",
    passToPass: ["build", "unit", "visual:kanban-board"]
  },
  {
    id: "kanban.card-color-token",
    bugType: "wrong_color_token_for_status_state",
    repo: "synth-kanban",
    route: "/board",
    viewport: desktop,
    file: kanbanStyles,
    find:
      ".task-card {\n  background: #faf8f4;\n  border: 1px solid #e7dfd5;",
    replace:
      ".task-card {\n  background: #fee2e2;\n  border: 1px solid #fca5a5;",
    title: "Kanban task cards use an error color treatment",
    issue:
      "Task cards should use the neutral board surface token. They now use an error treatment that makes every card look blocked.",
    failToPass: "visual:kanban-card-color-token",
    passToPass: ["build", "unit", "visual:kanban-mobile"],
    maxDiffRatio: 0.004
  }
];

export function mutationForIndex(index: number): Mutation {
  return mutations[index % mutations.length];
}

export function mutationFilePath(mutation: Mutation) {
  return path.join(fixtureDir(mutation.repo), mutation.file);
}
