// Credo 0.7.5 with Bloodoath, each in both roles.
import { play } from './cases.ts'
import { serve } from './main.ts'
import { playWithOath } from './tools.ts'

await playWithOath(serve, play)
