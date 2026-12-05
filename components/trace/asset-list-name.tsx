'use client';
import type {ReactNode} from 'react';
import {MaterialPhotoButton} from './material-thumbnail';

export function AssetListName({name,photoUrl,children}:{name:string;photoUrl?:string;children?:ReactNode}){
 return <span className="material-name-with-thumbnail">
  {photoUrl&&<MaterialPhotoButton key={photoUrl} thumbnail={photoUrl} original={photoUrl} name={name}/>}
  <span>{children??name}</span>
 </span>;
}
