import { IsString, IsEnum, IsOptional } from 'class-validator';
export class TransitionStateDto {
  @IsEnum(['FORMING', 'ACTIVE', 'WATCHING_ENTRY', 'IN_POSITION', 'WATCHING_EXIT', 'INVALIDATED', 'COMPLETED'])
  newState: string;
  @IsOptional() @IsString() reason?: string;
}
