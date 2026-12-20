-- Older Workers can keep writing the original aggregates. Only new events
-- with an observed request bucket participate in this breakdown.
CREATE TABLE pane_device_visits (
  day TEXT NOT NULL,
  revision_id TEXT NOT NULL,
  page_id TEXT NOT NULL,
  path TEXT NOT NULL,
  source TEXT NOT NULL,
  campaign TEXT NOT NULL,
  medium TEXT NOT NULL,
  campaign_source TEXT NOT NULL,
  device TEXT NOT NULL CHECK(device IN ('phone','tablet','desktop','unknown')),
  count INTEGER NOT NULL,
  PRIMARY KEY(day,revision_id,page_id,path,source,campaign,medium,campaign_source,device)
);

CREATE TABLE pane_device_inquiries (
  day TEXT NOT NULL,
  revision_id TEXT NOT NULL,
  page_id TEXT NOT NULL,
  path TEXT NOT NULL,
  source TEXT NOT NULL,
  campaign TEXT NOT NULL,
  medium TEXT NOT NULL,
  campaign_source TEXT NOT NULL,
  form_revision_id TEXT NOT NULL,
  form_page_id TEXT NOT NULL,
  form_path TEXT NOT NULL,
  form_id TEXT NOT NULL,
  device TEXT NOT NULL CHECK(device IN ('phone','tablet','desktop','unknown')),
  count INTEGER NOT NULL,
  PRIMARY KEY(day,revision_id,page_id,path,source,campaign,medium,campaign_source,form_revision_id,form_page_id,form_path,form_id,device)
);
