from pathlib import Path

from ml.train_model import CyberbullyingTrainer


if __name__ == "__main__":
    project_root = Path(__file__).resolve().parents[1]
    dataset_path = project_root / "data" / "training_dataset.csv"

    trainer = CyberbullyingTrainer(str(project_root))
    metadata = trainer.train_from_file(str(dataset_path))
    print("Training complete")
    print(f"Version: {metadata['version']}")
    print(f"Best model: {metadata['best_model']}")
