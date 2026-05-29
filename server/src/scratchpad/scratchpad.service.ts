import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { ScratchpadNote, ScratchpadNoteDocument } from './schemas/scratchpad-note.schema';

@Injectable()
export class ScratchpadService {
  constructor(@InjectModel(ScratchpadNote.name) private noteModel: Model<ScratchpadNoteDocument>) {}

  async create(data: { thesisId: string; userId: string; type: string; summary: string; source?: string; detail?: string }): Promise<ScratchpadNoteDocument> {
    return this.noteModel.create({
      ...data,
      thesisId: new Types.ObjectId(data.thesisId),
      userId: new Types.ObjectId(data.userId),
    });
  }

  async findByThesis(thesisId: string): Promise<ScratchpadNoteDocument[]> {
    return this.noteModel.find({ thesisId: new Types.ObjectId(thesisId) }).sort({ createdAt: -1 }).exec();
  }

  async update(id: string, data: Partial<ScratchpadNote>): Promise<ScratchpadNoteDocument> {
    return this.noteModel.findByIdAndUpdate(id, data, { new: true }).exec();
  }

  async delete(id: string): Promise<void> {
    await this.noteModel.deleteOne({ _id: id });
  }
}
