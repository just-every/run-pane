import {randomBytes} from 'node:crypto'

/** The key every installation is deployed with. It seals the sales tool's secret. */
export default ()=>randomBytes(32).toString('hex')
