/** Effective permissions are read on the server for every request. Never accept
 * an actor or an authorization decision supplied by a client. */
export type ProjectPermissions = {
  events_read: 'all' | 'shared' | 'legacy';
  availability_read: 'all' | 'shared' | 'none';
  availability_share: boolean;
  groups_read: 'all' | 'own';
  events_create: boolean;
  events_edit: 'none' | 'own' | 'visible';
  events_delete: 'none' | 'own' | 'visible';
  events_share: boolean;
  polls_create: boolean;
  polls_manage: 'none' | 'own' | 'visible';
  members_invite: boolean;
  members_remove: boolean;
  groups_manage: boolean;
  project_edit: boolean;
  repertoire_edit_songs?: boolean;
  permissions_manage: boolean;
};
export type PermissionContext = {
  enabled: boolean;
  customized?: boolean;
  owner_id: string;
  permissions: ProjectPermissions;
  members: { user_id: string; role: number; group_ids?: string[]; permissions: ProjectPermissions; revision: number }[];
};
export class PermissionError extends Error {
  constructor(message = 'Forbidden', public status = 403) { super(message); }
}
export function permissionsWithinCeiling(value: ProjectPermissions, ceiling: ProjectPermissions): boolean {
  const ranks: Record<string,string[]> = {
    events_read:['shared','legacy','all'],availability_read:['none','shared','all'],groups_read:['own','all'],
    events_edit:['none','own','visible'],events_delete:['none','own','visible'],polls_manage:['none','own','visible'],
  };
  return Object.entries(value).every(([key,v]) => {
    const maximum=(ceiling as any)[key];
    if(typeof v==='boolean')return !v || maximum===true;
    const order=ranks[key];
    return order!=null && order.includes(v) && order.includes(maximum) && order.indexOf(v)<=order.indexOf(maximum);
  });
}
export async function projectPermissionContext(admin: any, project: string, actor: string): Promise<PermissionContext> {
  const { data, error } = await admin.rpc('project_permissions_context', { p_project: project, p_actor: actor });
  if (error) throw new PermissionError('Project permissions unavailable', error.code === '42501' ? 403 : 503);
  if (!data?.permissions || !Array.isArray(data.members)) throw new PermissionError('Invalid permissions response', 503);
  return data;
}
export function canReadProjectEvent(context: PermissionContext, actor: string, entry: any, authorRole?: number): boolean {
  return entry.user_id === actor || context.permissions.events_read === 'all' ||
    (entry.entries_visibility ?? []).some((v: any) => v.user_id === actor) ||
    (context.permissions.events_read === 'legacy' && authorRole != null && authorRole < 2);
}
export function canManageProjectEvent(context: PermissionContext, actor: string, entry: any, action: 'events_edit' | 'events_delete', authorRole?: number): boolean {
  const scope = context.permissions[action];
  return scope === 'own' ? entry.user_id === actor :
    scope === 'visible' && canReadProjectEvent(context, actor, entry, authorRole);
}
export function visibleAvailabilityUsers(context: PermissionContext, actor: string): string[] {
  const actorGroups=new Set(context.members.find(m=>m.user_id===actor)?.group_ids ?? []);
  return context.members.filter(m => m.user_id === actor || (
    (!context.customized || context.permissions.groups_read==='all' || (m.group_ids??[]).some(id=>actorGroups.has(id))) &&
    (context.permissions.availability_read === 'all' ||
      (context.permissions.availability_read === 'shared' && m.permissions.availability_share)))).map(m=>m.user_id);
}
