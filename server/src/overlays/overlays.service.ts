import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Overlay, OverlayDocument } from './schemas/overlay.schema';

@Injectable()
export class OverlaysService {
  constructor(@InjectModel(Overlay.name) private overlayModel: Model<OverlayDocument>) {}

  async create(data: Partial<Overlay> & { thesisId: string }): Promise<OverlayDocument> {
    return this.overlayModel.create({ ...data, thesisId: new Types.ObjectId(data.thesisId) });
  }

  async findByThesis(thesisId: string): Promise<OverlayDocument[]> {
    return this.overlayModel.find({ thesisId: new Types.ObjectId(thesisId), isActive: true }).exec();
  }

  async toggle(id: string): Promise<OverlayDocument> {
    const overlay = await this.overlayModel.findById(id);
    overlay.isActive = !overlay.isActive;
    return overlay.save();
  }

  async delete(id: string): Promise<void> {
    await this.overlayModel.deleteOne({ _id: id });
  }
}
