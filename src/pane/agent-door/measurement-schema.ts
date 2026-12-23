// How an agent describes what the website should count. Pane checks the rules and its refusals name the goal or address.
import {goalTypes} from '../goals'

const goals={type:'array',description:'Every conversion goal you want counted: this list replaces the one pane.site.pages returns, so send the goals you keep too. An empty list removes them. Goal names and targets are readable in the public page source.',
 items:{type:'object',required:['name','type'],properties:{
  name:{type:'string',description:'Up to 60 characters, different for each goal. The same name reaches Vane, so use one name for one outcome.'},
  type:{type:'string',enum:[...goalTypes],description:'form counts a stored message, phone and email count clicks on a number or address, outbound counts clicks on a link to another website.'},
  page:{type:'string',description:'The slug of the page where it counts. Required for form. Leave it out to count on every page.'},
  target:{type:'string',description:'For outbound only: the host the link leads to, such as app.example.com. Leave it out to count every outbound link.'}}},
 examples:[[{name:'Trial started',type:'outbound',target:'app.example.com'},{name:'Question sent',type:'form',page:'contact'}]]}
const campaigns={type:'array',items:{type:'string'},examples:[['spring-sale','june-newsletter']],
 description:'utm_campaign names to add to the ones pane.site.pages returns. Up to 80 characters each: a letter first, then letters, digits, spaces, hyphens and underscores. They are public, so never a person’s name or an id. Only a person removes one.'}
const analytics={type:'object',description:'{vane:{origin, site}} connects this website to the company’s own Vane, so Vane counts each visit and goal. Leave it out to keep the connection, or send {vane:null} to end it. Google Analytics stays with the owner.',
 properties:{vane:{type:['object','null'],required:['origin','site'],properties:{
  origin:{type:'string',description:'The https address of the company’s Vane, under the same domain as this website, such as https://stats.example.com. The owner enters any other address in Pane.'},
  site:{type:'string',description:'The id Vane gave this website.'}}}}}

/** Page copy with the goals, the campaign names and the connection beside it. No page has to change for them. */
export const withMeasurement=<Copy extends {properties:object}>(copy:Copy)=>({...copy,required:[],properties:{...copy.properties,goals,campaigns,analytics}})
