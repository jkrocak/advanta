import { IsString, IsOptional, IsEnum, IsArray } from 'class-validator';
export class UpdateThesisDto {
  @IsOptional() @IsString() title?: string;
  @IsOptional() @IsEnum(['BULLISH', 'BEARISH', 'NEUTRAL']) marketBias?: string;
  @IsOptional() @IsString() entryTheory?: string;
  @IsOptional() @IsString() continuationTheory?: string;
  @IsOptional() @IsString() exitTheory?: string;
  @IsOptional() @IsString() invalidationTheory?: string;
  @IsOptional() @IsString() targetTheory?: string;
  @IsOptional() @IsArray() watchConditions?: string[];
  @IsOptional() @IsArray() assumptions?: string[];
  @IsOptional() @IsArray() risks?: string[];
}
