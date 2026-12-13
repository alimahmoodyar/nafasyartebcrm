import {authorize} from '@/lib/dot-oauth';
export function GET(request:Request){return authorize(request);}
export function POST(request:Request){return authorize(request);}
