// IPC channel names. Invoke channels return a value; event channels are pushed main -> renderer.

export const IPC = {
  // settings
  settingsGet: 'settings:get',
  settingsSet: 'settings:set',
  settingsSetApiKey: 'settings:set-api-key',
  pickFolder: 'dialog:pick-folder',

  // sessions / worktrees
  sessionsList: 'sessions:list',
  worktreeCreate: 'worktree:create',
  worktreeRemove: 'worktree:remove',
  worktreeImport: 'worktree:import',
  sessionStart: 'session:start',
  sessionStop: 'session:stop',
  sessionWrite: 'session:write',
  sessionSendPrompt: 'session:send-prompt',
  sessionResize: 'session:resize',
  sessionBuffer: 'session:buffer',
  sessionRename: 'session:rename',
  sessionMarkRead: 'session:mark-read',

  // traces / artifacts
  tracesGet: 'traces:get',
  artifactsGet: 'artifacts:get',
  artifactWrite: 'artifact:write',

  // ship
  shipStatus: 'ship:status',
  shipPush: 'ship:push',
  shipCreatePr: 'ship:create-pr',
  shipMerge: 'ship:merge',

  // misc
  openExternal: 'shell:open-external',
  openPath: 'shell:open-path',

  // events (main -> renderer)
  evSessions: 'ev:sessions',
  evData: 'ev:data',
  evTrace: 'ev:trace',
  evArtifacts: 'ev:artifacts',
  evFocusSession: 'ev:focus-session'
} as const
