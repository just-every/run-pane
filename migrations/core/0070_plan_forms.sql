-- A planned page with a form of its own stood or fell with every form of the website, because all forms
-- were one setting. Each form is now a part of its own. The triggers of 0068 read this view by its name,
-- and no stored row changes. The order of the forms is no part: no visitor sees it.
DROP VIEW pane_revision_parts;
CREATE VIEW pane_revision_parts AS
 SELECT r.id AS revision,'page:'||COALESCE(json_extract(p.value,'$.id'),json_extract(p.value,'$.slug')) AS part,p.value AS value
 FROM pane_revisions r,json_each(r.site,'$.pages') p
 UNION ALL SELECT r.id,'form:'||json_extract(f.value,'$.id'),f.value FROM pane_revisions r,json_each(r.site,'$.forms') f
 UNION ALL SELECT r.id,'site:'||s.key,s.value FROM pane_revisions r,json_each(r.site) s WHERE s.key NOT IN ('pages','posts','forms');
