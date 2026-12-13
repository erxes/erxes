export const getTimelineTaskDraft = (
  date: Date,
  context: {
    teamId?: string | null;
    projectId?: string;
    projectTeamIds?: readonly string[] | null;
  },
) => ({
  teamId: context.teamId || context.projectTeamIds?.[0],
  projectId: context.projectId,
  startDate: date,
  targetDate: date,
});
