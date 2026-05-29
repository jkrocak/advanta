import { IsString, IsOptional, IsEnum } from 'class-validator';
export class CreateThesisDto {
  @IsString() title: string;
  @IsString() originalPrompt: string;
  @IsOptional() @IsString() symbol?: string;
  @IsOptional() @IsString() timeframe?: string;
  @IsOptional() @IsEnum(['BULLISH', 'BEARISH', 'NEUTRAL']) marketBias?: string;
}
