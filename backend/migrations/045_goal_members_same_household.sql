-- Goals are shared inside a household. Leaving it used to keep the goal
-- memberships and pending invitations, so drop those between people who no
-- longer share a household. Deposits are not touched.
DELETE FROM savings_goal_members m
USING savings_goals g, users owner, users member
WHERE g.id = m.goal_id
  AND owner.id = g.user_id
  AND member.id = m.user_id
  AND (owner.household_id IS NULL OR owner.household_id IS DISTINCT FROM member.household_id);
