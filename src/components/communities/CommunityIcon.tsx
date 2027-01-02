import {Bike, BookOpen, Camera, Coffee, Globe2, Heart, Mountain, Music, Palette, Sparkles, UsersRound} from 'lucide-react';
import type {CommunityIcon as IconName} from '../../domains/d16_communities';
const icons={users:UsersRound,coffee:Coffee,mountain:Mountain,palette:Palette,music:Music,heart:Heart,camera:Camera,bike:Bike,book:BookOpen,globe:Globe2,sparkles:Sparkles};
export function CommunityIcon({name,className='w-6 h-6'}:{name:IconName;className?:string}){
 const Icon=icons[name]||UsersRound;return <Icon aria-hidden="true" className={className} strokeWidth={1.7}/>;
}
