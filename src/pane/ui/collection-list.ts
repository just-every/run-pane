import type {CollectionListContext} from '../../../public/pane-collection-list.mjs'
import {escape} from './kit'

export function collectionListSettings(context:CollectionListContext):string {
 return `<fieldset data-collection-list-settings hidden disabled>
 <legend>Collection list settings</legend>
 <div class="canvas-fields">
 <label>Collection<select data-collection-list-field="collection" aria-label="Collection"></select></label>
 <label>Display as<select data-collection-list-field="layout" aria-label="Display as"><option value="list">List</option><option value="grid">Grid</option></select></label>
 <label><input type="checkbox" data-collection-list-field="featuredOnly">Featured items only</label>
 <label>Filter by field<select data-collection-list-field="filter" aria-label="Filter by field"></select></label>
 <label data-collection-filter-value hidden>Filter value<span></span></label>
 <label>Visitor filter<select data-collection-list-field="visitorFilter" aria-label="Visitor filter"></select></label>
 <label>Date field<select data-collection-list-field="dateField" aria-label="Date field"></select></label>
 <label data-collection-date-mode hidden>Date filter<select data-collection-list-field="dateMode" aria-label="Date filter"><option value="upcoming">Upcoming only</option><option value="past">Past only</option><option value="today">Today</option><option value="next">Next days (including today)</option></select></label>
 <label data-collection-date-days hidden>Number of days<input type="number" min="1" max="365" step="1" data-collection-list-field="dateDays"></label>
 <label>Sort by<select data-collection-list-field="sort" aria-label="Sort by"></select></label>
 <label data-collection-sort-direction hidden>Sort direction<select data-collection-list-field="direction" aria-label="Sort direction"><option value="asc">Ascending</option><option value="desc">Descending</option></select></label>
 <label>Maximum items<input type="number" min="1" max="1000" step="1" placeholder="All items" data-collection-list-field="limit"></label>
 </div>
 </fieldset><textarea data-collection-list-context hidden>${escape(JSON.stringify(context))}</textarea>`
}
