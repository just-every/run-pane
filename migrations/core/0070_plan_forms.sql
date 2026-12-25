-- A planned page with a form of its own stood or fell with every form of the website, because all forms
-- were one setting. Each form is now a part of its own. The triggers of 0068 read this view by its name,
-- and no stored row changes. The order of the forms is no part: no visitor sees it.
-- A person who saves one page in the editor gives every page an id, the contact page its kind, every page with a form
-- its standard reply sentence and the page itself an empty list of links. Nobody wrote any of that, so a page counts
-- without it. Its id is in the part. src/pane/plan-parts.ts compares pages in the same way.
DROP VIEW pane_revision_parts;
CREATE VIEW pane_revision_parts AS
 SELECT r.id AS revision,'page:'||COALESCE(json_extract(p.value,'$.id'),json_extract(p.value,'$.slug')) AS part,
  json_remove(p.value,'$.id',CASE WHEN json_extract(p.value,'$.slug')='contact' AND json_extract(p.value,'$.kind')='contact' THEN '$.kind' ELSE '$.id' END,
   CASE WHEN json_array_length(p.value,'$.links')=0 THEN '$.links' ELSE '$.id' END,
   CASE WHEN json_extract(p.value,'$.replySentence') IN ('Please reply to me by email about this inquiry.','Please reply to me by email about this enquiry.',
    'Por favor, respóndanme por correo electrónico sobre esta consulta.','Veuillez me répondre par courriel au sujet de cette demande.') THEN '$.replySentence' ELSE '$.id' END) AS value
 FROM pane_revisions r,json_each(r.site,'$.pages') p
 UNION ALL SELECT r.id,'form:'||json_extract(f.value,'$.id'),f.value FROM pane_revisions r,json_each(r.site,'$.forms') f
 UNION ALL SELECT r.id,'site:'||s.key,s.value FROM pane_revisions r,json_each(r.site) s WHERE s.key NOT IN ('pages','posts','forms');
