/** The routes under places, with the grant an agent needs. A person needs the
 * inbox role, and the owner alone decides what the public can buy. */
export const reads=['','/events','/recipients','/export']
export const writes:Record<string,string>={'/events/save':'places:offer','/joining-link':'places:write','/add':'places:write','/change':'places:write','/attendance':'places:write','/payment':'places:write'}
export const placeRoutes=[...reads,...Object.keys(writes)].map(route=>'places'+route)
