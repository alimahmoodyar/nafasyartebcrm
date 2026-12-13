import {register} from '@/lib/dot-oauth';
export function POST(request:Request){return register(request);}
