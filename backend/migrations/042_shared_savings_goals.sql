-- Shared savings goal (N4): the goal's owner invites a member of their
-- household; once the member accepts, the goal shows in both apps and both can
-- deposit (each deposit still lowers its depositor's own balance). Declining
-- or leaving deletes the row. Additive: the previous backend version ignores it.
CREATE TABLE IF NOT EXISTS savings_goal_members (
  goal_id      uuid NOT NULL REFERENCES savings_goals(id) ON DELETE CASCADE,
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  invited_by   uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status       varchar(10) NOT NULL DEFAULT 'pending',
  created_at   timestamp NOT NULL DEFAULT now(),
  responded_at timestamp,
  PRIMARY KEY (goal_id, user_id),
  CONSTRAINT savings_goal_members_status_check CHECK (status IN ('pending', 'accepted'))
);
CREATE INDEX IF NOT EXISTS savings_goal_members_user_id_idx ON savings_goal_members(user_id);
