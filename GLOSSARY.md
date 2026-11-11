# Harvest Tracker

Harvest Tracker helps growers record gardens, plantings, growth, and harvests, individually or together in organizations and educational classrooms.

## Language

### Organizations and access

**Organization**:
A group of people that can own gardens. It is either standard or educational.
_Avoid_: Team, group, account

**Membership**:
A person's standing in one organization: invited, active, or removed. Only active memberships grant access.
_Avoid_: Enrollment, seat

**Member**:
A person with a membership in an organization, whatever their role. (There used to be a Member role; it was replaced by Contributor and Viewer.)
_Avoid_: User (when you mean someone in an organization)

**Role**:
A fixed, named set of capabilities that a membership holds: Manager, Contributor, or Viewer, or in an educational organization Educator, Student, or Viewer. Roles have ranks, and people can only manage those below them.
_Avoid_: Permission level, access level

**Capability**:
One specific thing a role may do, such as managing members or editing a bed.
_Avoid_: Permission (when you mean what a role grants)

**Manager**:
The built-in role that can manage an organization's members and permissions (Educator in an educational organization). "A manager" is whoever holds it. The owner always holds it, so an organization always has at least one.
_Avoid_: admin

**Owner**:
The one person who holds every capability in an organization, at first its creator. They can't be removed, and must transfer ownership before leaving. Not a role.
_Avoid_: admin, creator (the creator may have handed ownership on)

**Invite**:
A link or typed code, with an expiry, that lets a person join an organization with a chosen role. It is not addressed to a specific person.
_Avoid_: Invitation email, join request

**Garden override**:
A role given to one membership on one garden, replacing the role it holds across the organization. It comes before a role override.
_Avoid_: Permission row, exception

**Role override**:
Different access on one garden for everyone holding a role: Viewer, Contributor, or no access.
_Avoid_: Group permission

### Gardens

**Personal garden**:
A garden owned by one person. Only that person can see or change it, including when they belong to organizations.
_Avoid_: Private garden

**Organization garden**:
A garden owned by an organization and shared with its members according to their roles.
_Avoid_: Shared garden, team garden

**Garden**:
A logical garden, owned by exactly one person or one organization, that contains garden beds.
_Avoid_: Plot, farm

**Garden bed**:
A physical growing area inside a garden, with a stable QR identifier that survives renaming.
_Avoid_: Bed (on its own in user-facing text), plot, row
