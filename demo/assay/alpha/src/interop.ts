// The alpha of Credo 0.8 with Bloodoath, each in both roles.
import { playWithOath } from '../../peer/src/tools.ts'
import { play } from './cases.ts'
import { serve } from './main.ts'

await playWithOath(serve, play)
